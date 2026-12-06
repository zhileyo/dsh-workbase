import { forwardRef, useEffect, useImperativeHandle, useId, useRef, useState } from 'react';
import type { Command } from '../shared/commands.js';
import type { Project } from '../shared/model.js';
import type { RebindPreview } from '../shared/rebind.js';
import { DirectoryInput } from './DirectoryInput.js';
import { Icon } from './ui.js';

export interface RebindHandle { confirm(): Promise<void> }
export interface RebindStatus { busy: boolean; ready: boolean }

/**
 * 迁移到新目录：项目身份不变，换绑定目录并把项目文件、历史会话搬过去。
 * 只画内容，确认按钮由迁移弹窗的 footer 统一提供。
 */
export const RebindDirectory = forwardRef<RebindHandle, {
  project: Project; call(command: Command): Promise<unknown>;
  pickDirectory(): Promise<string | null>; onDone(): void; onStatus(status: RebindStatus): void;
}>(function RebindDirectory({ project, call, pickDirectory, onDone, onStatus }, ref) {
  const [directory, setDirectory] = useState(project.path);
  const [preview, setPreview] = useState<RebindPreview>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const errorId = useId();
  const ticket = useRef(0);
  const status = useRef(onStatus); status.current = onStatus;
  useEffect(() => {
    const value = directory.trim();
    if (!value) { setPreview(undefined); status.current({ busy: false, ready: false }); return; }
    const mine = ++ticket.current;
    status.current({ busy: true, ready: false });
    const timer = setTimeout(() => {
      void call({ op: 'rebind-preview', projectId: project.projectId, directory: value }).then(next => {
        if (mine !== ticket.current) return;
        const result = next as RebindPreview;
        setPreview(result); setError('');
        status.current({ busy: false, ready: result.blockers.length === 0 });
      }, cause => {
        if (mine !== ticket.current) return;
        setPreview(undefined);
        setError(cause instanceof Error ? cause.message : '检查迁移内容失败，请重试');
        status.current({ busy: false, ready: false });
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [directory, project.projectId, call]);
  useImperativeHandle(ref, () => ({ confirm: async () => {
    if (busy || !preview || preview.blockers.length) return;
    setBusy(true); setError('');
    try { await call({ op: 'rebind-confirm', token: preview.token }); onDone(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : '迁移失败，请重试'); }
    finally { setBusy(false); }
  } }));
  return <>
    <div className="wb-migration-projects">
      <div className="wb-migration-target"><span className="field">当前项目</span>
        <div className="wb-migration-current theme-select-trigger" title={project.title}>{project.title}</div></div>
      <DirectoryInput label="新的项目目录" value={directory} onChange={setDirectory} pickDirectory={pickDirectory}
        disabled={busy} autoFocus required describedBy={error ? errorId : undefined}/>
    </div>
    <section aria-label="迁移预览">
      <p className="dialog-description">{`把「${project.title}」迁移到新目录。项目名称、待办和设置不变；项目文件与历史会话一起搬过去，原目录会清空。`}</p>
      {preview && <p className="dialog-description">{`原目录：${preview.from}`}</p>}
      {preview && <p className="dialog-description">{`新目录：${preview.to}`}</p>}
      {preview?.create && <p className="dialog-description">新目录不存在，确认后新建并把项目文件搬进去。</p>}
      {preview && <p className="dialog-description">{`${preview.todos} 项未完成待办保留；${preview.sessions} 条历史会话将搬到新目录。`}</p>}
      {preview && preview.blockers.length > 0 && <div className="wb-warning" role="alert"><Icon name="alert"/><span>{preview.blockers.join('；')}</span></div>}
    </section>
    {error && <p id={errorId} role="alert" className="wb-warning">{error}</p>}
  </>;
});
