import { posix } from 'node:path';

/**
 * 未安装的官方连接器 bundle 不在宿主 pluginManager 的目录里，`readBundleDetail` 读不到详情。
 * 官方 plugin-detail 对「安装提供、尚未安装」的 bundle 走 npm 文件 CDN；工作台按同一规则和限制读取，
 * 并把文档内相对图片内联成 data URL（宿主 detail-file 路由只服务已列出的 bundle，未安装会 404）。
 */
const LANGUAGE_ID = /^[a-z]{2,8}(?:-[a-z0-9]{1,8})*$/u;
const VERSION_ID = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
export const NPM_DETAIL_MAX_DOCUMENT_BYTES = 1024 * 1024;
export const NPM_DETAIL_MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const NPM_DETAIL_TIMEOUT_MS = 15000;
const MAX_REDIRECTS = 3;
const MAX_IMAGES = 8;
const README_NAMES = ['README.md', 'readme.md', 'Readme.md', 'README.markdown', 'README'] as const;
const IMAGE_TYPES = new Map<string, string>([
  ['.png', 'image/png'], ['.jpg', 'image/jpeg'], ['.jpeg', 'image/jpeg'], ['.gif', 'image/gif'],
  ['.webp', 'image/webp'], ['.avif', 'image/avif'], ['.svg', 'image/svg+xml'],
]);
const encodePath = (path: string) => path.split('/').map(encodeURIComponent).join('/');
const NPM_CDNS: readonly ((name: string, version: string, path: string) => string)[] = [
  (name, version, path) => `https://cdn.jsdelivr.net/npm/${name}@${version}/${encodePath(path)}`,
  (name, version, path) => `https://unpkg.com/${name}@${version}/${encodePath(path)}`,
  (name, version, path) => `https://registry.npmmirror.com/${name}/${version}/files/${encodePath(path)}`,
];
const messageOf = (error: unknown) => error instanceof Error ? error.message : String(error);

type DetailFailureKind = 'network' | 'too-large' | 'invalid';
class NpmDetailError extends Error {
  constructor(readonly kind: DetailFailureKind, message: string) {
    super(message);
    this.name = 'NpmDetailError';
  }
}

export interface NpmConnectorDetail {
  status: 'found' | 'none';
  path?: string;
  markdown?: string;
  /** 文档内相对图片的内联数据地址，键为 Markdown 里书写的原始目标。 */
  images?: Record<string, string>;
}

/** 与官方 plugin-detail 相同的语言回退顺序：完整语言、逐级前缀、最后英文。 */
export function languageChain(language: string): string[] {
  const id = language.toLowerCase();
  if (!LANGUAGE_ID.test(id)) throw new NpmDetailError('invalid', `无效的语言标识：${language}`);
  const parts = id.split('-');
  const chain = parts.map((_, index) => parts.slice(0, parts.length - index).join('-'));
  return [...new Set([...chain, 'en'])];
}

function markdownOf(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes).replace(/^\uFEFF/u, '').replace(/^---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/u, '');
}

function detailPath(value: unknown, label: string): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || value.trim() === '' || value.includes('\\')
    || /^[A-Za-z][A-Za-z\d+.-]*:/u.test(value)
    || value.split('/').some(segment => segment === '' || segment === '.' || segment === '..')
    || !/\.(?:md|markdown)$/iu.test(value)) {
    throw new NpmDetailError('invalid', `${label} 必须是包内的 Markdown 相对路径`);
  }
  return value;
}

function imagePath(document: string, authored: string): { path: string; mediaType: string } | undefined {
  let decoded: string;
  try {
    decoded = decodeURIComponent(authored.replace(/[?#].*$/su, ''));
  } catch {
    return undefined;
  }
  if (decoded.includes('\\') || decoded.includes('\0')) return undefined;
  const normalized = posix.normalize(decoded.startsWith('/') ? decoded.slice(1) : posix.join(posix.dirname(document), decoded));
  if (normalized === '.' || normalized.startsWith('../') || normalized === '..' || posix.isAbsolute(normalized)) return undefined;
  const mediaType = IMAGE_TYPES.get(posix.extname(normalized).toLowerCase());
  return mediaType === undefined ? undefined : { path: normalized, mediaType };
}

async function fetchBody(url: string, maxBytes: number, requestFetch: typeof fetch, timeoutMs: number):
Promise<{ ok: true; bytes: Uint8Array } | { ok: false; status: number }> {
  const origin = new URL(url).origin;
  const signal = AbortSignal.timeout(timeoutMs);
  let target = url;
  let response: Response | undefined;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    try {
      response = await requestFetch(target, { signal, redirect: 'manual' });
    } catch (error) {
      throw new NpmDetailError('network', `无法读取 ${target}：${messageOf(error)}`);
    }
    const location = response.status >= 300 && response.status < 400 ? response.headers.get('location') : null;
    if (location === null || !URL.canParse(location, target) || new URL(location, target).origin !== origin) break;
    await response.body?.cancel().catch(() => undefined);
    target = new URL(location, target).href;
  }
  const answer = response as Response;
  if (!answer.ok) {
    await answer.body?.cancel().catch(() => undefined);
    return { ok: false, status: answer.status };
  }
  const declared = Number(answer.headers.get('content-length') ?? 0);
  if (Number.isFinite(declared) && declared > maxBytes) {
    await answer.body?.cancel().catch(() => undefined);
    throw new NpmDetailError('too-large', `${url} 超过 ${String(maxBytes)} 字节`);
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = answer.body?.getReader();
  if (reader) {
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > maxBytes) {
          await reader.cancel().catch(() => undefined);
          throw new NpmDetailError('too-large', `${url} 超过 ${String(maxBytes)} 字节`);
        }
        chunks.push(value);
      }
    } catch (error) {
      if (error instanceof NpmDetailError) throw error;
      throw new NpmDetailError('network', `读取 ${url} 失败：${messageOf(error)}`);
    } finally {
      reader.releaseLock();
    }
  }
  return { ok: true, bytes: Buffer.concat(chunks) };
}

/** 按官方顺序询问公共 npm 文件 CDN；404 表示包内没有该文件，网络失败或其它状态换下一个源。 */
async function readNpmFile(name: string, version: string, path: string, maxBytes: number,
  requestFetch: typeof fetch, timeoutMs: number): Promise<Uint8Array | undefined> {
  const failures: string[] = [];
  for (const urlOf of NPM_CDNS) {
    const url = urlOf(name, version, path);
    try {
      const body = await fetchBody(url, maxBytes, requestFetch, timeoutMs);
      if (body.ok) return body.bytes;
      if (body.status === 404) return undefined;
      failures.push(`${url}: HTTP ${String(body.status)}`);
    } catch (error) {
      if (error instanceof NpmDetailError && error.kind === 'too-large') throw error;
      failures.push(messageOf(error));
    }
  }
  throw new NpmDetailError('network', failures.join('; '));
}

const destinationsOf = (markdown: string): string[] => {
  const list: string[] = [];
  for (const match of markdown.matchAll(/!\[[^\]]*\]\(([^)\s]+)(?:\s+[^)]*)?\)/g)) {
    const destination = (match[1] ?? '').trim().replace(/^<|>$/g, '');
    if (destination && !/^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(destination) && !list.includes(destination)) list.push(destination);
  }
  return list;
};

async function inlineImages(packageName: string, version: string, document: string, markdown: string,
  requestFetch: typeof fetch, timeoutMs: number): Promise<Record<string, string> | undefined> {
  const images: Record<string, string> = {};
  for (const destination of destinationsOf(markdown).slice(0, MAX_IMAGES)) {
    const image = imagePath(document, destination);
    if (!image) continue;
    try {
      const bytes = await readNpmFile(packageName, version, image.path, NPM_DETAIL_MAX_IMAGE_BYTES, requestFetch, timeoutMs);
      if (bytes) images[destination] = `data:${image.mediaType};base64,${Buffer.from(bytes).toString('base64')}`;
    } catch {
      // 单张图片缺失或超限不影响详情正文，前端保留替代文字。
    }
  }
  return Object.keys(images).length > 0 ? images : undefined;
}

/** 读取已发布版本连接器包的详情文档：locale meta.detail 优先，其次 README，并把相对图片内联。 */
export async function readNpmConnectorDetail(packageName: string, version: string, language: string,
  requestFetch: typeof fetch = fetch, timeoutMs = NPM_DETAIL_TIMEOUT_MS): Promise<NpmConnectorDetail> {
  if (!VERSION_ID.test(version)) return { status: 'none' };
  const read = (path: string, maxBytes: number) => readNpmFile(packageName, version, path, maxBytes, requestFetch, timeoutMs);
  let declared: string | undefined;
  for (const lang of languageChain(language)) {
    const region = lang.replace(/^([a-z]{2,3})-([a-z]{2})$/u, (_match, base: string, two: string) => `${base}-${two.toUpperCase()}`);
    for (const name of new Set([lang, region])) {
      const label = `locale/${name}.json`;
      const bytes = await read(label, NPM_DETAIL_MAX_DOCUMENT_BYTES);
      if (bytes === undefined) continue;
      let value: unknown;
      try {
        value = (JSON.parse(new TextDecoder().decode(bytes)) as { meta?: unknown } | null)?.meta;
      } catch (error) {
        throw new NpmDetailError('invalid', `${label} 解析失败：${messageOf(error)}`);
      }
      const detail = detailPath(typeof value === 'object' && value !== null ? (value as { detail?: unknown }).detail : undefined,
        `${label}: meta.detail`);
      if (detail !== undefined) declared = detail;
      break;
    }
    if (declared !== undefined) break;
  }
  let path: string;
  let markdown: string;
  if (declared !== undefined) {
    const bytes = await read(declared, NPM_DETAIL_MAX_DOCUMENT_BYTES);
    if (bytes === undefined) throw new NpmDetailError('invalid', `${declared} 不存在`);
    path = declared; markdown = markdownOf(bytes);
  } else {
    let found = false;
    path = ''; markdown = '';
    for (const name of README_NAMES) {
      const bytes = await read(name, NPM_DETAIL_MAX_DOCUMENT_BYTES);
      if (bytes === undefined) continue;
      path = name; markdown = markdownOf(bytes); found = true; break;
    }
    if (!found) return { status: 'none' };
  }
  const images = await inlineImages(packageName, version, path, markdown, requestFetch, timeoutMs);
  return { status: 'found', path, markdown, ...(images ? { images } : {}) };
}
