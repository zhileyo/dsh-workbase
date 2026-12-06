import { cp, readdir, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { WorkbaseError } from '../shared/model.js';

/** 同盘 rename，跨盘退回复制后删除；搬目录时两种都要能走通。 */
export async function moveEntry(from: string, to: string) {
  try { await rename(from, to); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EXDEV') throw error;
    await cp(from, to, { recursive: true, force: true });
    await rm(from, { recursive: true, force: true });
  }
}

/** 把原目录下的条目搬进空目录；中途失败先把已搬的搬回原处，搬不回的条目写进错误。 */
export async function moveFiles(from: string, to: string): Promise<string[]> {
  const moved: string[] = [];
  try {
    for (const name of await readdir(from)) {
      await moveEntry(join(from, name), join(to, name));
      moved.push(name);
    }
  } catch {
    const stuck = await restoreFiles(to, from, moved);
    throw new WorkbaseError('directory-unavailable', stuck.length
      ? `项目文件搬移失败，有 ${stuck.length} 个条目没能搬回原目录：${stuck.join('、')}`
      : '项目文件搬移失败，已还原');
  }
  return moved;
}

/** 逐项搬回；返回没能搬回的条目名，调用方据此如实报错，不能声称已还原。 */
export async function restoreFiles(from: string, to: string, names: string[]): Promise<string[]> {
  const stuck: string[] = [];
  for (const name of [...names].reverse())
    await moveEntry(join(from, name), join(to, name)).catch(() => { stuck.push(name); });
  return stuck;
}
