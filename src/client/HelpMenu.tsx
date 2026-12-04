import { useId, useRef, useState } from 'react';
import { Icon, usePopup } from './ui.js';
import { workbaseVersion } from '../shared/version.js';
import { CHANGELOG_URL, FEEDBACK_URL, releaseNoteOverflow, visibleReleaseNotes, type ReleaseNote } from '../shared/release-notes.js';

const SEEN_KEY = 'dsh.workbase.seen-release';
const readSeen = () => { try { return typeof window === 'undefined' ? '' : window.localStorage.getItem(SEEN_KEY) ?? '' } catch { return '' } };
const rememberSeen = (version: string) => { try { window.localStorage.setItem(SEEN_KEY, version) } catch { /* 存储被禁用时只是每次都提示一次 */ } };

/**
 * 顶栏帮助入口：问号按钮 + 「更新内容 / 问题反馈」两项。
 * 不用 ui.tsx 的 Menu：那里每行只有标签，这里需要在行尾放版本号与外链箭头，
 * 而弹出定位、外部点击收起与方向键导航仍沿用同一个 usePopup。
 */
export function HelpMenu({ disabled, onShowNotes }: { disabled?: boolean; onShowNotes(): void }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const id = useId();
  const [seen, setSeen] = useState(readSeen);
  const { open, close, toggle, onKeyDown } = usePopup({ trigger, popup, disabled, align: 'right', focusSelected: false });
  const latest = visibleReleaseNotes()[0];
  const unseen = !!latest && latest.version !== seen;
  const label = unseen ? '帮助与反馈，有未读更新' : '帮助与反馈';
  const showNotes = () => { close(false); if (latest) { rememberSeen(latest.version); setSeen(latest.version) } onShowNotes() };
  const feedback = () => { close(false); window.open(FEEDBACK_URL, '_blank', 'noopener,noreferrer') };
  return <>
    <button type="button" ref={trigger} className="wb-icon" title={label} aria-label={label}
      aria-haspopup="menu" aria-expanded={open} aria-controls={id} disabled={disabled} onClick={toggle}>
      <Icon name="help"/>{unseen && <span className="header-dot" aria-hidden="true"/>}
    </button>
    {open && <div className="wb-menu menu" id={id} role="menu" ref={popup} style={{ position: 'fixed', inset: 'auto', margin: 0 }} onKeyDown={onKeyDown}>
      <button type="button" role="menuitem" onClick={showNotes}>
        <span className="menu-label">更新内容</span>{latest && <span className="menu-meta">{latest.version}</span>}
      </button>
      <button type="button" role="menuitem" onClick={feedback}>
        <span className="menu-label">问题反馈</span><span className="menu-meta"><Icon name="external" size={13}/></span>
      </button>
      {workbaseVersion && <p className="fields-note">当前版本 {workbaseVersion}</p>}
    </div>}
  </>;
}

/** 「更新内容」弹窗主体：版本倒序，最多展开最近几条，其余指向仓库里的完整台账。 */
export function ReleaseNotes({ onClose, notes = visibleReleaseNotes(), overflow = releaseNoteOverflow, currentVersion = workbaseVersion }: {
  onClose(): void; notes?: readonly ReleaseNote[]; overflow?: boolean; currentVersion?: string;
}) {
  return <div className="release-notes">
    {notes.length
      ? <ul className="release-list">{notes.map(note => <li key={note.version} className="release-item">
        <h3>{note.version}{note.date && <span className="release-date">{note.date}</span>}{note.version === currentVersion && <span className="release-tag">当前</span>}</h3>
        <ul className="release-points">{note.highlights.map(point => <li key={point}>{point}</li>)}</ul>
      </li>)}</ul>
      : <p className="dialog-description">这一版还没有写更新说明。</p>}
    <footer>
      {overflow && <a className="release-more" href={CHANGELOG_URL} target="_blank" rel="noopener noreferrer">查看全部版本</a>}
      <button type="button" className="wb-primary" onClick={onClose}>关闭</button>
    </footer>
  </div>;
}
