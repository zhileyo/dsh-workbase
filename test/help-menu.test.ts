import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

/** 构建期 define 在测试环境不存在，这里补上版本号，用例才能覆盖「当前版本」标记。 */
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string };
(globalThis as { __WB_VERSION__?: string }).__WB_VERSION__ = pkg.version;

const { FEEDBACK_URL, CHANGELOG_URL, RELEASE_NOTE_LIMIT, releaseNotes: notes, visibleReleaseNotes, releaseNoteOverflow, parseReleaseNotes } = await import('../src/shared/release-notes.js');
const { HelpMenu, ReleaseNotes } = await import('../src/client/HelpMenu.js');
const workbase = readFileSync(new URL('../src/client/Workbase.tsx', import.meta.url), 'utf8');

test('release-notes.json 每条都有版本、日期与至少一条用户可感的更新', () => {
  assert.ok(notes.length > 0);
  for (const note of notes) {
    assert.match(note.version, /^\d+\.\d+\.\d+$/, `版本号格式不正确：${note.version}`);
    assert.match(note.date, /^\d{4}-\d{2}-\d{2}$/, `日期格式不正确：${note.date}`);
    assert.ok(note.highlights.length > 0, `${note.version} 没有写更新内容`);
    assert.ok(note.highlights.every(point => point.trim().length > 0), `${note.version} 存在空条目`);
  }
});

test('版本严格倒序且不重复', () => {
  const versions = notes.map(note => note.version);
  assert.equal(new Set(versions).size, versions.length, '版本号重复');
  const order = (left: string, right: string) => {
    const [a, b, c] = left.split('.').map(Number) as [number, number, number];
    const [x, y, z] = right.split('.').map(Number) as [number, number, number];
    return a - x || b - y || c - z;
  };
  for (let index = 1; index < versions.length; index += 1) {
    assert.ok(order(versions[index - 1] as string, versions[index] as string) > 0, `顺序错误：${versions[index - 1]} 之后是 ${versions[index]}`);
  }
  // 不校验与 package.json 的版本差：文案只在有用户可感变化时才写，本来就会落后若干补丁；
  // 而 prepublishOnly 会在版本号被提升之后重跑用例，任何「等于 package.json」的对齐断言都会在那里失效。
});

test('弹窗最多展开 5 个版本，更早的版本交给「查看全部版本」', () => {
  assert.equal(RELEASE_NOTE_LIMIT, 5);
  assert.equal(visibleReleaseNotes().length, Math.min(RELEASE_NOTE_LIMIT, notes.length));
  assert.equal(releaseNoteOverflow, notes.length > RELEASE_NOTE_LIMIT);
});

test('更新内容列出每条版本的日期、要点，并给当前版本打标', () => {
  const latest = notes[0] as { version: string; date: string; highlights: string[] };
  // 当前版本由调用方传入：发版前 package.json 还是上一个补丁，构建注入的版本与文案不是同一个来源。
  const html = renderToStaticMarkup(createElement(ReleaseNotes, { onClose: () => {}, currentVersion: latest.version }));
  assert.match(html, new RegExp(`class="release-item"`));
  assert.match(html, new RegExp(`>${latest.version.replace(/\./g, '\\.')}<span class="release-date">${latest.date}<`));
  assert.ok(latest.highlights.every(point => html.includes(point)), '最新版本要点没有全部渲染');
  assert.equal(html.match(/class="release-tag"/g)?.length, 1, '「当前」标记只能出现一次');
  assert.match(html, /<span class="release-tag">当前<\/span>/);
  assert.match(html, /class="release-more" href="https:\/\/github\.com\/zhileyo\/dsh-workbase\/releases" target="_blank" rel="noopener noreferrer">查看全部版本</);
  assert.match(html, /<button type="button" class="wb-primary">关闭<\/button>/);
  const unknown = renderToStaticMarkup(createElement(ReleaseNotes, { onClose: () => {}, currentVersion: '0.0.0' }));
  assert.doesNotMatch(unknown, /class="release-tag"/, '版本对不上时不能打标');
});

test('问题反馈指向飞书表单，更新内容指向仓库的 Release 列表', () => {
  assert.equal(FEEDBACK_URL, 'https://my.feishu.cn/share/base/form/shrcnNazebJiMw5LWd7jpe9SGge');
  assert.equal(CHANGELOG_URL, 'https://github.com/zhileyo/dsh-workbase/releases');
});

test('换成裸数组或带空条目也能读，坏文件不至于让弹窗整块空白', () => {
  const asArray = parseReleaseNotes([
    { version: '1.2.0', date: '2026-11-28', highlights: ['甲'] },
    { version: '1.1.0', date: '', highlights: ['乙'] },
  ]);
  assert.equal(asArray.length, 2);
  assert.equal(asArray[1]?.date, '', '缺日期不该被丢，只是不显示日期');
  assert.deepEqual(parseReleaseNotes({ notes: [{ version: '1.0.0', highlights: ['丙'] }] }).map(note => note.version), ['1.0.0']);
  // 没有版本号或没有任何要点，都无法在弹窗里成条，直接跳过。
  assert.deepEqual(parseReleaseNotes({ notes: [{ highlights: ['无版本'] }, { version: '0.9.0', highlights: [] }] }), []);
  assert.deepEqual(parseReleaseNotes('nonsense'), []);
});

test('一条文案都没有时显示空态说明，不留空白弹窗', () => {
  const html = renderToStaticMarkup(createElement(ReleaseNotes, { onClose: () => {}, notes: [], overflow: false }));
  assert.match(html, /class="dialog-description">这一版还没有写更新说明。</);
  assert.doesNotMatch(html, /release-list/);
  assert.doesNotMatch(html, /release-more/, '没有更多版本时不该出现「查看全部版本」');
});

test('没看过最新说明时，帮助按钮带未读圆点', () => {
  const html = renderToStaticMarkup(createElement(HelpMenu, { onShowNotes: () => {} }));
  // 顶栏按材质分组：图标按钮走描边款（不带 flat），与设置页「取消」同材质。
  assert.match(html, /<button type="button" class="wb-icon" title="帮助与反馈，有未读更新" aria-label="帮助与反馈，有未读更新" aria-haspopup="menu" aria-expanded="false"/);
  assert.match(html, /<span class="header-dot" aria-hidden="true"><\/span>/);
  assert.match(html, /<circle cx="12" cy="12" r="9"\/>/);
});

test('看过最新版本后不再提示未读', async () => {
  const { releaseNotes } = await import('../src/shared/release-notes.js');
  const latest = releaseNotes[0];
  assert.ok(latest);
  (globalThis as { window?: unknown }).window = { localStorage: { getItem: () => latest.version } };
  try {
    const html = renderToStaticMarkup(createElement(HelpMenu, { onShowNotes: () => {} }));
    assert.match(html, /title="帮助与反馈" aria-label="帮助与反馈"/);
    assert.doesNotMatch(html, /header-dot/, '看过之后不该再提示');
  } finally {
    delete (globalThis as { window?: unknown }).window;
  }
});

test('顶栏用主按钮 + 描边图标分组，不再用分隔条', () => {
  assert.match(workbase, /className="header-add primary"/, '添加项目应为主按钮实心底');
  assert.match(workbase, /<IconButton name="settings" outlined label="工作台设置"/, '设置按钮应为描边款');
  assert.doesNotMatch(workbase, /header-separator/, '材质分组后不再需要顶栏分隔条');
});

test('顶栏在设置之后、项目侧栏之前插入帮助入口，更新内容走统一弹窗外壳', () => {
  const settings = workbase.indexOf('<IconButton name="settings" outlined label="工作台设置"');
  const help = workbase.indexOf('<HelpMenu disabled={!snapshot || busy} onShowNotes={() => setDialog({ kind: \'notes\' })}/>');
  const sidebar = workbase.indexOf('{selected && api.renderProjectSidebar?.()}');
  assert.ok(settings > 0 && help > settings && sidebar > help, '帮助入口没有落在设置与侧栏之间');
  assert.match(workbase, /notes: '更新内容'/);
  assert.match(workbase, /case 'notes': return <ReleaseNotes onClose=\{close\}\/>;/);
  assert.match(workbase, /dialog\.kind === 'notes' \? 'wb-release-notes-dialog' : undefined/);
  const styles = readFileSync(new URL('../src/client/styles.css', import.meta.url), 'utf8');
  assert.match(styles, /\.wb \.wb-dialog\.wb-release-notes-dialog\{[^}]*width:min\(860px,100%\);height:min\(620px,100%\)/);
  assert.match(styles, /\.wb \.wb-dialog\.wb-release-notes-dialog \.release-list\{flex:1;min-height:0;max-height:none\}/);
});
