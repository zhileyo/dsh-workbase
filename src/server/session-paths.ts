import path from 'node:path';
import type { MaintenancePersistence, SessionHeader } from './host-contract.js';

/**
 * 宿主 JSONL 后端的会话目录布局。搬迁与清理必须用同一份编码：
 * 两边各写一套时，含空格、中文或超长路径会推出两个不同目录，会话被写进宿主不会读的位置。
 */
const encoded = (text: string) => text.replace(/[^A-Za-z0-9._-]/g,
  ch => `~${ch.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}`);

/** 项目目录键：分隔符先拍平，再做逐码元转义、去前导 `-`、限长 251。 */
export const sessionProjectKey = (cwd: string) =>
  `--${(encoded(cwd.replace(/[\\/:]+/g, '-')).replace(/^-+/, '') || 'root').slice(0, 251)}--`;

/** 会话目录名：`.`/`..` 不能直接当目录名。 */
export const sessionSegment = (id: string) => id === '.' ? '~002E' : id === '..' ? '~002E~002E' : encoded(id);

/** 项目目录下的会话子目录绝对路径。 */
export const sessionDirectory = (root: string, cwd: string, id: string) =>
  path.join(path.resolve(root), 'sessions', sessionProjectKey(cwd), sessionSegment(id));

/** 会话日志文件名；宿主升级格式时这里跟着改，`sessionStorageDirectory` 的校验正则同步。 */
export const SESSION_LOG = 'session.v4.jsonl.zstd';

/** 只认官方 JSONL 后端的专属会话目录，不能把任意 locate 路径当成递归删除授权。 */
export function sessionStorageDirectory(p: Pick<MaintenancePersistence, 'name' | 'root' | 'config'>,
  h: SessionHeader, location: { kind: string; path: string }): string | undefined {
  const root = p.root ?? p.config?.root;
  // 0.3.0-rc.2 起 Cordis Service 把实例 name 设为服务名 sessionPersistence；旧宿主暴露后端名，两者都接受。
  if ((p.name !== undefined && p.name !== 'session-persistence-jsonl' && p.name !== 'sessionPersistence')
      || location.kind !== 'jsonl' || !root
      || !path.isAbsolute(root) || !path.isAbsolute(location.path) || !h.id
      || !/^session(?:\.v[1-9][0-9]*)?\.jsonl(?:\.zstd)?$/.test(path.basename(location.path))) return;
  if (h.cwd !== undefined && !h.cwd) return;
  const project = h.cwd === undefined ? '_no-cwd' : sessionProjectKey(h.cwd);
  const directory = path.join(path.resolve(root), project, sessionSegment(h.id));
  return path.resolve(location.path) === path.join(directory, path.basename(location.path)) ? directory : undefined;
}
