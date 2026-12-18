import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, lstatSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';

/** 探测当前环境能否创建可正常 lstat 的文件与目录符号链接；Windows 未开启开发者模式或缺少权限时为 false。 */
function detectSymlink(): boolean {
  const root = mkdtempSync(path.join(tmpdir(), 'wb-symlink-probe-'));
  try {
    const file = path.join(root, 'file');
    writeFileSync(file, '');
    const fileLink = path.join(root, 'file-link');
    symlinkSync(file, fileLink);
    if (!lstatSync(fileLink).isSymbolicLink()) return false;
    const directory = path.join(root, 'dir');
    mkdirSync(directory);
    const directoryLink = path.join(root, 'dir-link');
    symlinkSync(directory, directoryLink, process.platform === 'win32' ? 'dir' : undefined);
    if (!lstatSync(directoryLink).isSymbolicLink()) return false;
    return true;
  } catch {
    return false;
  } finally {
    try { rmSync(root, { recursive: true, force: true }); } catch { /* 清理失败不影响探测结论。 */ }
  }
}

/** Windows 无符号链接权限时可退回目录联接；部分环境能创建联接但无法按符号链接读取，需要实际探测。 */
function detectJunction(): boolean {
  if (process.platform !== 'win32') return false;
  const root = mkdtempSync(path.join(tmpdir(), 'wb-junction-probe-'));
  try {
    const directory = path.join(root, 'dir');
    mkdirSync(directory);
    const link = path.join(root, 'link');
    symlinkSync(directory, link, 'junction');
    return lstatSync(link).isSymbolicLink();
  } catch {
    return false;
  } finally {
    try { rmSync(root, { recursive: true, force: true }); } catch { /* 清理失败不影响探测结论。 */ }
  }
}

function detectSqlite3(): boolean {
  try {
    return spawnSync('sqlite3', ['-version'], { stdio: 'ignore' }).status === 0;
  } catch {
    return false;
  }
}

export const canSymlink = detectSymlink();
export const canDirectoryLink = canSymlink || detectJunction();
export const hasSqlite3 = detectSqlite3();
export const symlinkSkip = canSymlink ? false : '本机无法创建符号链接';
export const directoryLinkSkip = canDirectoryLink ? false : '本机无法创建可用的目录链接';
export const sqlite3Skip = hasSqlite3 ? false : '本机未安装 sqlite3';
