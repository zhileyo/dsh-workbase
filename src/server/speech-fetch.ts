import { z } from 'zod';
import { WorkbaseError } from '../shared/model.js';
import { speechConfigSchema, speechMediaSchema } from '../shared/speech.js';
import type { Speech } from './speech.js';
const input = z.object({ version: z.string().max(500).nullable(), manual: z.boolean().optional() }).strict();
const cloneInput = z.object({
  config: speechConfigSchema, key: z.string().max(4000).optional(),
  name: z.string().trim().min(1).max(100).optional(),
  sample: speechMediaSchema,
}).strict();
const MAX_CLONE_BODY = 28 * 1024 * 1024;
/** 语音克隆上传专用路由；由 Connection 精确路由强制校验 owner，图片/音频正文不进入普通 RPC。 */
export async function speechCloneFetch(speech: Speech, request: Request): Promise<Response> {
  if (request.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/json')
    return new Response('invalid content type', { status: 415 });
  const reader = request.body?.getReader();
  if (!reader) return new Response('empty body', { status: 400 });
  try {
    const chunks: Uint8Array[] = []; let size = 0;
    for (;;) {
      const part = await reader.read(); if (part.done) break;
      size += part.value.byteLength;
      if (size > MAX_CLONE_BODY) { await reader.cancel(); return new Response('body too large', { status: 413 }); }
      chunks.push(part.value);
    }
    let payload: unknown;
    try { payload = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
    catch { return new Response('invalid request body', { status: 400 }); }
    const parsed = cloneInput.safeParse(payload);
    if (!parsed.success) return Response.json({ message: '语音克隆参数不合法' }, { status: 400 });
    return Response.json(await speech.cloneVoice(parsed.data, request.signal));
  } catch (error) {
    return Response.json({ message: error instanceof WorkbaseError ? error.message : '语音克隆失败' },
      { status: error instanceof WorkbaseError && error.code === 'invalid' ? 400 : 500 });
  } finally { reader.releaseLock(); }
}
/** Connection精确Fetch路由已经强制校验owner。 */
export async function speechFetch(speech: Speech, request: Request): Promise<Response> {
  if (request.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/json')
    return new Response('invalid content type', { status: 415 });
  const reader = request.body?.getReader();
  if (!reader) return new Response('empty body', { status: 400 });
  try {
    const chunks: Uint8Array[] = []; let size = 0;
    for (;;) {
      const part = await reader.read(); if (part.done) break;
      size += part.value.byteLength;
      if (size > 2048) { await reader.cancel(); return new Response('body too large', { status: 413 }); }
      chunks.push(part.value);
    }
    const parsed = input.safeParse(JSON.parse(Buffer.concat(chunks).toString('utf8')));
    if (!parsed.success) return new Response('invalid request', { status: 400 });
    return await speech.openStream(parsed.data.version, request.signal, parsed.data.manual);
  } catch (error) {
    return Response.json({ message: error instanceof WorkbaseError ? error.message : '流式播报请求失败' },
      { status: error instanceof WorkbaseError && error.code === 'conflict' ? 409 : 400 });
  } finally { reader.releaseLock(); }
}
