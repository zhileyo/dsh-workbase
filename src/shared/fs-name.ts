/**
 * Windows 保留设备名与非法字符的唯一判定：创建项目目录（server/host.ts）、
 * 技能命名（shared/skills.ts）与恢复归档（server/restore-archive.ts）三条入口
 * 共用同一份清单，改清单只改这里，避免三处正则漂移。
 */
/** Windows 保留设备名：作为名称或目录段、带 `.` 后缀时同样命中（con.txt、COM1）。 */
export const isWindowsReservedName = (name: string) =>
  /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name);
/** Windows 文件名非法字符：不含路径分隔符，分隔符由各入口按自身语境单独校验。 */
export const hasWindowsIllegalChar = (name: string) => /[<>:"|?*]/.test(name);
/**
 * 项目目录名单段校验：创建项目目录（server/host.ts）与克隆远程仓库（server/service.ts）共用，
 * 保证两条入口接受的名字完全一致。返回 null 表示可用。
 */
export function projectNameIssue(name: string): string | null {
  if (!name.trim() || name !== name.trim() || name === '.' || name === '..' || /[\\/\u0000-\u001f]/.test(name)) return '项目名称包含非法文件夹字符';
  if (process.platform === 'win32' && (hasWindowsIllegalChar(name) || /[. ]$/.test(name) || isWindowsReservedName(name))) return '项目名称包含非法文件夹字符';
  return null;
}
