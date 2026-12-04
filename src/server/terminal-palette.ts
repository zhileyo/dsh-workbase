import { z } from 'zod';
import { CATPPUCCIN_REVISION, catppuccinSchema, flavours, type TerminalColors } from '../shared/terminal-palette.js';
import { WorkbaseError } from '../shared/model.js';

// 固定官方版本，不接受任意URL。下载仅返回草稿，保存成功前不改变当前配置。
// fetcher 可注入：下载链路每条错误分支都要能被用例直接驱动，测试不触网。
// 远端响应是外部输入，解析失败一律包成带独立 code 的 WorkbaseError，
// 不把 ZodError / SyntaxError / TimeoutError 原样抛给 rpc 的统一映射（会被报成「参数不合法」）。
//
// 多源与退避只提高可达性，不放宽安全边界：三个地址都硬编码、指向同一个 revision，
// 任一源返回的内容都要过同一套结构与体积校验；单次请求超时 8s，整体预算 25s，
// 避免多源串行把「正在下载…」拖到用户以为卡死。
const sources = (revision: string) => [
  `https://raw.githubusercontent.com/catppuccin/palette/${revision}/palette.json`,
  `https://cdn.jsdelivr.net/gh/catppuccin/palette@${revision}/palette.json`,
  `https://fastly.jsdelivr.net/gh/catppuccin/palette@${revision}/palette.json`,
];
const attemptTimeout = 8000;
const retryDelay = 500;
const totalBudget = 25000;
const maxAttempts = 2;
const maxBytes = 262144;

// 非 200 与网络错误属于瞬时失败：先退避重试同一源，仍失败再换源。
// 结构不完整、体积超限是内容层面的失败，重试同一源没有意义，直接换源。
const transient = (error: unknown) => error instanceof WorkbaseError
  ? error.code === 'palette-download'
  : !(error instanceof DOMException && error.name === 'AbortError');

const pause = (ms: number, signal: AbortSignal) => new Promise<void>((resolve, reject) => {
  if (signal.aborted) { reject(signal.reason); return; }
  const abort = () => { clearTimeout(timer); reject(signal.reason); };
  const timer = setTimeout(() => { signal.removeEventListener('abort', abort); resolve(); }, ms);
  signal.addEventListener('abort', abort, { once: true });
});

async function readPalette(response: Response) {
  if (!response.ok) throw new WorkbaseError('palette-download', 'Catppuccin 下载失败，请重试。');
  const reader = response.body?.getReader();
  if (!reader) throw new WorkbaseError('palette-incomplete', 'Catppuccin 色板不完整。');
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.length;
      if (size > maxBytes) { await reader.cancel(); throw new WorkbaseError('palette-too-large', 'Catppuccin 色板过大。'); }
      chunks.push(part.value);
    }
  } finally { reader.releaseLock(); }
  let source: Record<string, unknown>;
  try {
    source = z.record(z.string(), z.unknown()).parse(JSON.parse(Buffer.concat(chunks).toString('utf8')));
  } catch { throw new WorkbaseError('palette-incomplete', 'Catppuccin 色板不完整。'); }
  const result: Record<string, TerminalColors> = {};
  for (const flavour of flavours) {
    const parsed = z.object({ colors: z.record(z.string(), z.object({ hex: z.string().regex(/^#[0-9a-fA-F]{6}$/) })) }).safeParse(source[flavour]);
    if (!parsed.success) throw new WorkbaseError('palette-incomplete', 'Catppuccin 色板不完整。');
    const data = parsed.data;
    const get = (key: string) => {
      const value = data.colors[key]?.hex;
      if (!value) throw new WorkbaseError('palette-incomplete', 'Catppuccin 色板不完整。');
      return value;
    };
    result[flavour] = {
      background: get('base'), foreground: get('text'), cursor: get('rosewater'), selectionBackground: get('surface1'),
      black: get('surface1'), red: get('red'), green: get('green'), yellow: get('yellow'),
      blue: get('blue'), magenta: get('mauve'), cyan: get('teal'), white: get('subtext1'),
      brightBlack: get('surface2'), brightRed: get('red'), brightGreen: get('green'), brightYellow: get('yellow'),
      brightBlue: get('blue'), brightMagenta: get('mauve'), brightCyan: get('teal'), brightWhite: get('subtext0'),
    };
  }
  return { catppuccin: catppuccinSchema.parse(result), sourceRevision: CATPPUCCIN_REVISION };
}

export async function downloadCatppuccin(signal: AbortSignal, fetcher: typeof fetch = fetch) {
  const urls = sources(CATPPUCCIN_REVISION);
  const deadline = Date.now() + totalBudget;
  let failure: unknown;
  next:
  for (const url of urls) {
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      if (attempt > 0) await pause(retryDelay, signal);
      const remaining = deadline - Date.now();
      if (remaining <= 0) break;
      try {
        const response = await fetcher(url, {
          signal: AbortSignal.any([signal, AbortSignal.timeout(Math.min(attemptTimeout, remaining))]), redirect: 'error',
        });
        return await readPalette(response);
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') throw error;
        failure = error;
        if (!transient(error)) continue next;
      }
    }
  }
  if (failure instanceof WorkbaseError && failure.code !== 'palette-download') throw failure;
  throw new WorkbaseError('palette-download', `Catppuccin 下载失败，已尝试 ${urls.length} 个源，请检查网络后重试。`);
}
