import type { Context } from '@deepseek-ai/cordis';
import type {} from '@deepseek-ai/dsh-workspace';
import type {} from '@deepseek-ai/dsh-api-session-controller';
import type {} from '@deepseek-ai/dsh-session-query';
import type {} from '@deepseek-ai/dsh-agent-preset-registry';
import { WorkspaceId } from '@deepseek-ai/dsh-workspace';
import { SessionId } from '@deepseek-ai/dsh-session';
import type { SessionRequestId } from '@deepseek-ai/dsh-api-session-controller';
import { lstat, mkdir, realpath, rmdir, rm, stat } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { WorkbaseError } from '../shared/model.js';
import { cloneProgress } from '../shared/project-clone.js';
import { projectNameIssue } from '../shared/fs-name.js';
import { extractConversation } from '../shared/session.js';
import { z } from 'zod';
import type { HostPort } from './service.js';
import type { GitBranches } from '../shared/model.js';
import { createDiagnostics } from './diagnostics.js';
import { createSessionMaintenance } from './session-maintenance.js';
import { createSessionSearch } from './session-search.js';
import { relocateSession, relocateSessionDetailed, sessionsInDirectory } from './session-relocate.js';
import { optionalService, relocateDeps, readSessionPage, workspaceAvailable, workspaceDirectory,
  workspaceEnvironmentDirectories, type DesktopFilesLike, type LegacyDirectoryOpener, type ModelCatalogLike,
  type ModelControllerLike } from './host-contract.js';
import { AttachmentId, type AttachmentStore, type ImageAttachmentRef } from '@deepseek-ai/dsh-attachment';
import { todoImageSchema, todoAttachmentSchema, MAX_TODO_ATTACHMENT_BYTES } from '../shared/todo.js';
import { defaultProjectInitialization, groupFileOptions, projectInitializationSchema, type ProjectInitializationInput } from '../shared/project-initialization.js';
import { initializeProject, completeProjectInitialization } from './project-initialization.js';
import { resolveDshHome } from '@deepseek-ai/dsh-home-paths';
import { saveRuleFiles } from './project-rules.js';
const titleProjection = z.object({ title: z.string() });
/** 需要编码工具的内置预设：与内置模式文案表里的 id 同批，判断口径只写在这里。 */
const CODING_TOOL_PRESETS = new Set(['ptc', 'minimal']);
/**
 * git 属于外部进程：仓库损坏、网络盘挂起或凭据提示都可能让它永远不退出，
 * 而分支读取在串行队列里，一次挂起会连带堵住后续待办与快照。
 */
const GIT_TIMEOUT_MS = 15_000;
/**
 * 模型目录：0.3.0-rc.2 起搬到独立的 modelController 服务；旧宿主仍挂在 sessionController.modelCatalog 上。
 * 两处都探测不到就明确报 unsupported，不按版本号猜。
 */
async function modelCatalog(ctx: Context): Promise<ModelCatalogLike> {
  const controller = optionalService<ModelControllerLike>(ctx, 'modelController');
  if (typeof controller?.catalog === 'function') return controller.catalog();
  const legacy = ctx.sessionController as unknown as { modelCatalog?: () => Promise<ModelCatalogLike> } | undefined;
  if (typeof legacy?.modelCatalog === 'function') return legacy.modelCatalog();
  throw new WorkbaseError('unsupported', '当前宿主不提供模型目录');
}
const runGit = (cwd: string, args: string[], signal?: AbortSignal) => new Promise<{ code: number; out: string; err: string }>(resolve => {
  if (signal?.aborted) { resolve({ code: -1, out: '', err: '已取消' }); return; }
  const child = spawn('git', args, { cwd, windowsHide: true });
  let out = '', err = '', settled = false;
  const finish = (result: { code: number; out: string; err: string }) => {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
    resolve(result);
  };
  const abort = () => { child.kill('SIGKILL'); finish({ code: -1, out, err: '已取消' }); };
  const timer = setTimeout(() => {
    child.kill('SIGKILL');
    finish({ code: -1, out, err: `git 超时（${GIT_TIMEOUT_MS}ms 未退出）` });
  }, GIT_TIMEOUT_MS);
  signal?.addEventListener('abort', abort, { once: true });
  child.stdout?.on('data', chunk => { out += String(chunk); });
  child.stderr?.on('data', chunk => { err += String(chunk); });
  child.on('error', () => finish({ code: -1, out, err: 'git 命令不可用' }));
  child.on('close', code => finish({ code: code ?? -1, out, err }));
});
/**
 * 克隆没有总时长上限（大仓库几分钟属正常），只防挂起：没有任何输出超过 CLONE_IDLE_TIMEOUT_MS 才视为卡死。
 * GIT_TERMINAL_PROMPT=0 让缺凭据直接失败而不是停在看不见的提示上。
 */
const CLONE_IDLE_TIMEOUT_MS = 30_000;
export interface CloneProgress { percent: number | null; message: string }
export type GitRunner = (args: string[], options: { signal?: AbortSignal; onStderr(chunk: string): void }) =>
  Promise<{ code: number; out: string; err: string }>;
export interface CloneOptions {
  signal?: AbortSignal; idleTimeoutMs?: number; run?: GitRunner;
  onProgress?(progress: CloneProgress): void;
}
const spawnGit = (args: string[], options: { signal?: AbortSignal; idleTimeoutMs: number; onStderr(chunk: string): void }) =>
  new Promise<{ code: number; out: string; err: string }>(resolve => {
    if (options.signal?.aborted) { resolve({ code: -1, out: '', err: '已取消' }); return; }
    const child = spawn('git', args, { windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } });
    let out = '', err = '', settled = false, idle: NodeJS.Timeout | undefined;
    const finish = (result: { code: number; out: string; err: string }) => {
      if (settled) return;
      settled = true; clearTimeout(idle); options.signal?.removeEventListener('abort', abort); resolve(result);
    };
    const abort = () => { child.kill('SIGKILL'); finish({ code: -1, out, err: '已取消' }); };
    const touch = () => { clearTimeout(idle); idle = setTimeout(() => { child.kill('SIGKILL'); finish({ code: -1, out, err: `git 克隆超时（${options.idleTimeoutMs}ms 无输出）` }); }, options.idleTimeoutMs); };
    options.signal?.addEventListener('abort', abort, { once: true });
    child.stdout?.on('data', (chunk: { toString(): string }) => { out += String(chunk); touch(); });
    child.stderr?.on('data', (chunk: { toString(): string }) => { const text = String(chunk); err += text; options.onStderr(text); touch(); });
    child.on('error', () => finish({ code: -1, out, err: 'git 命令不可用' }));
    child.on('close', code => finish({ code: code ?? -1, out, err }));
    touch();
  });
/** 把 git 的 stderr 压成一句能看懂的话：去掉进度行与 remote: 前缀，只留最后几行关键信息。 */
export function cloneFailureMessage(result: { code: number; err: string }): string {
  const lines = result.err.split(/\r?\n|\r/).map(line => line.trim())
    .map(line => line.replace(/^remote:\s*/, '')).filter(line => line && !/^[A-Za-z][A-Za-z ]*:\s+\d+%/.test(line));
  const message = lines.slice(-3).join('；').slice(0, 300);
  if (/git 命令不可用|spawn.*ENOENT/i.test(result.err)) return '未检测到 git，请先安装 git 并确保它在 PATH 中';
  return message || `git clone 失败（退出码 ${result.code}）`;
}
/**
 * 把 url 克隆到 target。调用方必须保证 target 事先不存在：失败或取消时整个目录由这里删除，
 * 所以不会误删用户已有内容。地址放在 -- 之后，git 不会把它当选项解析。
 */
export async function cloneRepository(url: string, target: string, options: CloneOptions = {}): Promise<string> {
  const run: GitRunner = options.run ?? ((args, inner) => spawnGit(args, { ...inner, idleTimeoutMs: options.idleTimeoutMs ?? CLONE_IDLE_TIMEOUT_MS }));
  try { await stat(target); throw new WorkbaseError('directory-exists', '同名文件夹已存在，可打开该目录或修改名称'); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  let stderr = '';
  const result = await run(['clone', '--progress', '--', url, target], { signal: options.signal, onStderr: chunk => {
    stderr = (stderr + chunk).slice(-16_384);
    const progress = cloneProgress(stderr);
    if (progress) options.onProgress?.(progress);
  } });
  if (result.code === 0) return target;
  await rm(target, { recursive: true, force: true }).catch(() => {});
  if (options.signal?.aborted) throw new WorkbaseError('cancelled', '克隆已取消');
  throw new WorkbaseError('clone-failed', cloneFailureMessage({ code: result.code, err: result.err || stderr }));
}
/**
 * 分支读取失败要分两种：git 明确说「不是仓库」才降级成「无分支」；
 * 未安装、权限拒绝、仓库损坏都必须显式报错，否则界面上只看得到「没有分支」。
 */
export function gitHeadVerdict(head: { code: number; out: string; err: string }):
{ kind: 'ready'; current: string } | { kind: 'absent' } | { kind: 'failed'; message: string } {
  if (head.code === 0) return { kind: 'ready', current: head.out.trim() };
  const detail = head.err.trim();
  if (/not a git repository|不是 ?git ?仓库/i.test(detail)) return { kind: 'absent' };
  return { kind: 'failed', message: `git 无法读取当前分支：${detail || `退出码 ${head.code}`}` };
}
export async function createProjectDirectory(root: string, name: string, initialization?: ProjectInitializationInput) {
  const settings = projectInitializationSchema.parse(initialization ?? defaultProjectInitialization());
  if (!root || !path.isAbsolute(root)) throw new WorkbaseError('invalid-root', '请先在设置中配置绝对路径项目根目录');
  const nameIssue = projectNameIssue(name);
  if (nameIssue) throw new WorkbaseError('invalid-name', nameIssue);
  const canonical = await realpath(root);
  if (!(await stat(canonical)).isDirectory()) throw new WorkbaseError('invalid-root', '项目根目录不是文件夹');
  const directory = path.join(canonical, name);
  try { await mkdir(directory); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST')
      throw new WorkbaseError('directory-exists', '同名文件夹已存在，可打开该目录或修改名称');
    throw error;
  }
  const owned = await lstat(directory);
  try { await initializeProject(directory, name, groupFileOptions(settings.create)); }
  catch (error) {
    let cleaned = false;
    try {
      const current = await lstat(directory);
      if (current.isDirectory() && current.ino === owned.ino && current.dev === owned.dev) {
        await rmdir(directory); cleaned = true;
      }
    } catch { /* 不删除非空或已被替换的目录。 */ }
    throw new WorkbaseError('initialization-failed',
      `${error instanceof Error ? error.message : '项目初始化失败'}。${cleaned ? '本次创建的目录已回滚，可重试。' : `目录已保留：${directory}。请检查残留内容后重试。`}`);
  }
  return directory;
}

export async function completeProjectDirectory(directory: string, name: string, initialization: ProjectInitializationInput) {
  const settings = projectInitializationSchema.parse(initialization);
  if (!path.isAbsolute(directory)) throw new WorkbaseError('invalid-root', '请提供绝对路径项目目录');
  const canonical = await realpath(directory);
  if (!(await lstat(canonical)).isDirectory()) throw new WorkbaseError('invalid-root', '项目目录不是文件夹');
  try { return await completeProjectInitialization(canonical, name, groupFileOptions(settings.existing)); }
  catch (error) {
    throw new WorkbaseError('initialization-failed', `项目初始化补齐失败：${error instanceof Error ? error.message : '目录不可用'}。已有内容已保留，请检查目录后重试：${canonical}`);
  }
}

export const runDirectoryOpener = (command: string, args: string[]) => new Promise<void>((resolve, reject) => {
  const child = spawn(command, args, { stdio: 'ignore', windowsHide: true });
  child.once('error', error => reject(new WorkbaseError('reveal-failed', `目录打开失败：${error.message}`)));
  child.once('close', (code, signal) => {
    if (code === 0) resolve();
    else reject(new WorkbaseError('reveal-failed', `目录打开失败：${command} 退出 ${code ?? signal ?? '未知'}`));
  });
});

export function createHost(ctx: Context, openDirectory = runDirectoryOpener): HostPort {
  // updatedAt 仅随用户消息变化；标题缓存必须同时跟踪官方投影水位。
  // 没有投影时重新折叠，避免把手工改名永久留在旧缓存中。
  const titleCache = new Map<string, { stamp: string; title: string }>();
  const maintenance = createSessionMaintenance(ctx);
  const searchSessions = createSessionSearch(ctx);
  return {
    ...createDiagnostics(ctx, maintenance),
    saveRules: (previous, value, targets) => saveRuleFiles(resolveDshHome(), previous, value, targets),
    async saveTodoAttachment(data, mediaType, name) {
      const store = ctx.get('attachments') as AttachmentStore | undefined;
      if (!store) throw new WorkbaseError('unsupported', '宿主未启用附件服务');
      const ref = await store.saveFile({ data, name });
      return todoAttachmentSchema.parse({ attachmentId: ref.attachmentId, bytes: ref.bytes, name: ref.name, mediaType });
    },
    async readTodoAttachment(attachment, signal) {
      const store = ctx.get('attachments') as AttachmentStore | undefined;
      if (!store) throw new WorkbaseError('unsupported', '宿主未启用附件服务');
      const chunks: Uint8Array[] = [];
      let size = 0;
      for await (const chunk of store.readFileStream({ attachmentId: AttachmentId(attachment.attachmentId), name: attachment.name, bytes: attachment.bytes }, signal)) {
        size += chunk.length;
        if (size > MAX_TODO_ATTACHMENT_BYTES) throw new WorkbaseError('invalid', '附件不能超过10MiB');
        chunks.push(chunk);
      }
      if (size !== attachment.bytes) throw new WorkbaseError('invalid', '附件长度校验失败');
      return Buffer.concat(chunks);
    },
    async saveTodoImage(data, mediaType) {
      const store = ctx.get('attachments') as AttachmentStore | undefined;
      if (!store) throw new WorkbaseError('unsupported', '宿主未启用图片附件服务');
      const ref = await store.saveImage({ data, mediaType });
      return todoImageSchema.parse({ attachmentId: ref.attachmentId, mediaType: ref.mediaType,
        bytes: ref.bytes, width: ref.width, height: ref.height });
    },
    async readTodoImage(image, signal) {
      const store = ctx.get('attachments') as AttachmentStore | undefined;
      if (!store) throw new WorkbaseError('unsupported', '宿主未启用图片附件服务');
      return (await store.readImage(image as ImageAttachmentRef, signal)).data;
    },
    async workspaces() {
      return Promise.all(ctx.workspaceRegistry.list().map(async w => {
        const path = workspaceDirectory(ctx.workspaceRegistry, w) ?? '';
        return {
          workspaceId: w.id, path,
          // 与平台工作区行一致：default-workspace 显示为「默认工作区」。
          title: w.title === 'default-workspace' ? '默认工作区' : w.title,
          available: await workspaceAvailable(ctx.workspaceRegistry, w, path), sessionIds: [...w.sessionIds],
        };
      }));
    },
    async sessions(signal = new AbortController().signal) {
      const result = await ctx.sessionController.list({}, signal);
      const archived = new Set(ctx.workspaceRegistry.archivedSessionIds);
      const items = result.items.filter(s => s.origin !== 'subagent');
      const stamp = (s: typeof items[number]) => JSON.stringify([
        s.updatedAt, s.projections?.kind, s.projections?.asOfSeq, s.projections?.values.title,
      ]);
      const stale = items.filter(s => !s.projections || titleCache.get(s.sessionId)?.stamp !== stamp(s));
      if (stale.length) {
        try {
          const observations = await ctx.get('sessionQuery')?.readTitleSnapshots(stale.map(s => s.sessionId), signal) ?? [];
          for (const observation of observations) {
            const session = stale.find(s => s.sessionId === observation.sessionId);
            if (!session) continue;
            if (observation.status !== 'fulfilled') continue;
            const title = observation.value.title?.title.trim() ?? '';
            titleCache.set(session.sessionId, { stamp: stamp(session), title });
          }
        } catch { /* 折叠失败时沿用缓存与投影回退，不阻塞快照。 */ }
      }
      // 空会话也可能已有手工标题；仅在没有标题时使用默认名称。
      return items.map(s => {
        const projected = titleProjection.safeParse(s.projections?.values.title);
        const folded = titleCache.get(s.sessionId)?.title.trim();
        const title = folded || (projected.success && projected.data.title.trim()) || (s.blank ? '新会话' : '未命名会话');
        return { sessionId: s.sessionId, title,
          updatedAt: s.updatedAt, archived: archived.has(s.sessionId), running: s.running,
          ...(s.cwd ? { cwd: s.cwd } : {}) };
      });
    },
    async rename(workspaceId, title) {
      const workspace = ctx.workspaceRegistry.list().find(w => w.id === workspaceId);
      if (!workspace) throw new Error('项目已从宿主移除');
      await workspace.setTitle(title);
    },
    async remove(id) { await ctx.workspaceRegistry.delete(WorkspaceId(id)); },
    /**
     * 迁移把项目身份并到目标后，会话文件仍留在源目录，宿主只能把它们放进「未分组」。
     * 这里按会话头部 cwd 做物理搬迁；宿主缺私有入口或会话已释放不了时返回 false，退回未分组。
     */
    async relocateSession(sessionId: string, workspaceId: string) {
      return relocateSession(relocateDeps(ctx), sessionId, workspaceId)
        .catch(error => { ctx.logger?.warn(`workbase: 搬移会话 ${sessionId} 出错：${error instanceof Error ? error.message : String(error)}`); return false; });
    },
    async relocateSessionDetailed(sessionId: string, workspaceId: string) {
      return relocateSessionDetailed(relocateDeps(ctx), sessionId, workspaceId)
        .catch(error => ({ ok: false, reason: 'error', detail: error instanceof Error ? error.message : String(error) }));
    },
    sessionsInDirectory: (path: string) => sessionsInDirectory(relocateDeps(ctx), path),
    async attachSession(workspaceId, sessionId) {
      const workspace = ctx.workspaceRegistry.get(WorkspaceId(workspaceId));
      if (!workspace) throw new Error('项目已从宿主移除');
      // 0.4.0 起 attachSession 按会话 id 记账，不再比较会话头 cwd；归属校验由调用方按环境目录完成。
      await workspace.attachSession(sessionId as Parameters<typeof workspace.attachSession>[0]);
    },
    workspaceDirectories(workspaceId) {
      const workspace = ctx.workspaceRegistry.get(WorkspaceId(workspaceId));
      return workspace ? workspaceEnvironmentDirectories(ctx.workspaceRegistry, workspace) : [];
    },
    async register(directory, title) {
      const workspace = await ctx.workspaceRegistry.create(directory, title);
      const path = workspaceDirectory(ctx.workspaceRegistry, workspace) ?? directory;
      return { workspaceId: workspace.id, title: workspace.title, path,
        available: await workspaceAvailable(ctx.workspaceRegistry, workspace, path), sessionIds: [...workspace.sessionIds] };
    },
    createDirectory: createProjectDirectory,
    completeInitialization: completeProjectDirectory,
    cloneRepository,
    search: searchSessions,
    searchStatus: searchSessions.status,
    async catalog() {
      const [roster, catalog] = await Promise.all([ctx.agentPresets.remoteExportList(), modelCatalog(ctx)]);
      return {
        presets: roster.presets.map(p => {
          // 宿主对内置预设不返回 name；这个标记决定内置文案与编码工具要求，先落成局部变量，避免逐处重复判断。
          const builtInPreset = p.name === undefined;
          const builtInText = builtInPreset ? ({
            standard: ['标准模式', '处理代码、文件和资料，适合大多数任务。Agent 会按需使用检索、编辑和终端等工具。'],
            chat: ['聊天模式', '接近 DeepSeek 网页端的对话体验：按需联网搜索、阅读链接后作答。不读写文件，也不运行命令。'],
            ptc: ['PTC 模式', '包含标准模式的所有能力，更适合批量调用工具，并对结果进行筛选、整理、去重、统计或汇总的任务。'],
            minimal: ['极简模式', 'Agent 使用终端和图片读取工具，并支持上下文压缩，适合测试和对比其基础表现。'],
            cordis: ['创造模式', '用对话定制 DSH：让 Agent 编写插件，添加新功能或界面；也能组合工具和提示词，创建自己的模式。'],
          } as Record<string, [string, string]>)[p.id] : undefined;
          return { ...p, name: builtInText?.[0] ?? p.name ?? p.id, description: builtInText?.[1] ?? p.description, builtIn: !!builtInText,
            requiresCodingTools: builtInPreset && CODING_TOOL_PRESETS.has(p.id) };
        }),
        models: catalog.groups.flatMap(group => group.models.map(model => ({
          provider: group.id, providerName: group.name, id: model.id, name: model.name,
        }))),
        defaultModel: catalog.default, failures: catalog.failures.map(failure => ({ name: failure.name, message: failure.message })),
      };
    },
    async begin(workspaceId, agentPreset) {
      return ctx.sessionController.create({ workspaceId: WorkspaceId(workspaceId), agentPreset });
    },
    async configureModel(sessionId, provider, model) {
      await ctx.sessionController.selectModel({ sessionId: SessionId(sessionId), provider, model });
    },
    async submit(input, signal) {
      await ctx.sessionController.selectModel({ sessionId: SessionId(input.sessionId), provider: input.provider, model: input.model });
      await ctx.sessionController.prompt({
        sessionId: SessionId(input.sessionId), requestId: input.requestId as SessionRequestId,
        mode: 'queue', content: [{ type: 'text', text: input.text }],
      }, signal);
    },
    async renameSession(id, title) {
      await ctx.sessionController.rename({ sessionId: SessionId(id), title });
      titleCache.delete(id);
    },
    async deleteSession(id, expectedIdentity) {
      // 用户已确认永久删除：允许驱逐宿主内存中的会话，否则被预览或读取过的会话始终不算冷会话、永远删不掉。
      if (!await maintenance.deleteSession(id, { expectedIdentity, evict: true }))
        throw new WorkbaseError('delete-failed', '会话仍有活动或状态已变化，请停止后刷新重试');
      titleCache.delete(id);
    },
    async readSession(sessionId, signal) {
      // 0.4.0 起平台 SessionController 用 events()；旧宿主 page() 作为兼容回退。
      const result = await readSessionPage(ctx.sessionController,
        { address: { kind: 'session', sessionId: sessionId as never }, maxMessages: 40 }, signal);
      return { hasEarlier: result.hasMore, messages: extractConversation(result.records).messages };
    },
    async reveal(path) {
      // 已核验公开接口：省略 action 打开目录本身，reveal 在父目录中选中它。
      const files = optionalService<DesktopFilesLike>(ctx, 'desktopFiles');
      if (typeof files?.canOpen === 'function' && typeof files.open === 'function' && files.canOpen()) {
        const result = await files.open({ path }, new AbortController().signal);
        if (result?.opened !== true) throw new WorkbaseError('reveal-unconfirmed', '宿主未确认目录打开成功');
        return;
      }
      // 旧宿主（0.2.x）把目录打开挂在会话控制器上；新宿主删去后只保留上面的探测与本地兜底。
      const controller = ctx.sessionController as unknown as LegacyDirectoryOpener | undefined;
      if (typeof controller?.canOpenWorkspacePath === 'function'
          && typeof controller.openWorkspacePath === 'function' && controller.canOpenWorkspacePath()) {
        const result = await controller.openWorkspacePath({ path }, new AbortController().signal);
        if (result?.opened !== true) throw new WorkbaseError('reveal-unconfirmed', '宿主未确认目录打开成功');
        return;
      }
      const command = process.platform === 'win32' ? 'explorer' : process.platform === 'darwin' ? 'open' : 'xdg-open';
      await openDirectory(command, [path]);
    },
    async gitBranches(projectPath, signal) {
      // 平台未公开分支接口：直接在项目目录运行 git 读取当前分支与本地分支列表。
      const verdict = gitHeadVerdict(await runGit(projectPath, ['rev-parse', '--abbrev-ref', 'HEAD'], signal));
      if (verdict.kind === 'absent') return { git: false, current: '', branches: [] };
      if (verdict.kind === 'failed') throw new WorkbaseError('git-failed', verdict.message);
      const head = { current: verdict.current };
      signal.throwIfAborted();
      const list = await runGit(projectPath, ['branch', '--format=%(refname:short)'], signal);
      const branches = list.out.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
      return { git: true, current: head.current, branches };
    },
  };
}
