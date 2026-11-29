/**
 * 克隆远程仓库的纯函数：地址校验、目录名推导、进度解析。
 * 不碰文件系统与网络，服务端与客户端共用同一套口径。
 */
/** 允许的传输协议：ext:: 与 file:// 能执行命令或绕过「远程」语义，不在白名单里。 */
const REMOTE_URL = /^(?:(?:https?|ssh|git):\/\/\S+|[A-Za-z0-9._-]+@[A-Za-z0-9.-]+:\S+)$/;
const PROGRESS_LINE = /^(?:remote:\s*)?([A-Za-z][A-Za-z ]*?):\s+(\d+)% \(\d+\/\d+\)/;

export function cloneUrlIssue(url: string): string | null {
  const value = url.trim();
  if (!value) return '请输入仓库地址';
  if (value.startsWith('-')) return '仓库地址不能以 - 开头';
  if (/\s/.test(value)) return '仓库地址不能包含空白字符';
  if (!REMOTE_URL.test(value)) return '仅支持 http、https、ssh、git 协议或 git@主机:路径 形式的地址';
  return null;
}

/** 从地址最后一段推导目录名；推不出合法文件夹名时返回空串，由用户补填。 */
export function cloneTargetName(url: string): string {
  const value = url.trim().replace(/\/+$/, '').replace(/\.git$/i, '');
  const cut = Math.max(value.lastIndexOf('/'), value.lastIndexOf(':'));
  const name = cut >= 0 ? value.slice(cut + 1) : '';
  if (!name || name.length > 200 || name === '.' || name === '..' || /[\\/\u0000-\u001f<>:"|?*]/.test(name) || /[. ]$/.test(name)) return '';
  return name;
}

/** 解析 git --progress 的 stderr：计数行给百分比，最后一行非空输出作为状态文案。 */
export function cloneProgress(stderr: string): { percent: number | null; message: string } | null {
  const lines = stderr.split(/\r?\n|\r/).map(line => line.trim()).filter(Boolean);
  const last = lines.at(-1);
  if (!last) return null;
  let percent: number | null = null;
  for (let index = lines.length - 1; index >= 0; index--) {
    const match = PROGRESS_LINE.exec(lines[index]!);
    if (match) { percent = Number(match[2]); break; }
  }
  const match = last.match(PROGRESS_LINE);
  const message = match ? `${match[1]}: ${match[2]}%` : last;
  return { percent, message: message.slice(0, 200) };
}
