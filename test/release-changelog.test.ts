import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { commitGroupsSort, sectionOf, transform } from '../release-notes-writer.mjs';
// @ts-expect-error 本地 mjs 没有 d.ts
import { releaseDate, releaseNoteEntry, withReleaseNote } from '../release-sync-docs.mjs';
import { parseReleaseNotes, releaseNotes } from '../src/shared/release-notes.js';

const config = readFileSync(new URL('../release.config.mjs', import.meta.url), 'utf8');
const notesFile = () => readFileSync(new URL('../src/shared/release-notes.json', import.meta.url), 'utf8');
const note = (version: string, highlights: string[]) => ({ version, date: '2026-01-01', highlights });

test('中文 type 归到对应章节，英文与旧类型别名也认，未登记的保持原样', () => {
  assert.equal(sectionOf('新增特性'), '新功能');
  assert.equal(sectionOf('新增文件'), '新功能');
  assert.equal(sectionOf('问题修复'), '问题修复');
  assert.equal(sectionOf('代码重构'), '代码重构');
  assert.equal(sectionOf('编译代码'), '编译与依赖');
  assert.equal(sectionOf('CI/CD'), 'CI/CD');
  assert.equal(sectionOf('文档修改'), '文档');
  assert.equal(sectionOf('样式修改'), '样式');
  assert.equal(sectionOf('chore'), '其他');
  assert.equal(sectionOf('自定义类型'), '自定义类型');
});

test('新增特性与 CI/CD 可被解析，发版级别与全局规则一致', async () => {
  // @ts-expect-error 本地 mjs 配置没有 d.ts
  const { parserOpts, releaseRules } = await import('../release.config.mjs');
  assert.deepEqual(parserOpts.headerPattern.exec('新增特性(ui)：0.3.0 增加批量导入入口')?.slice(1),
    ['新增特性', 'ui', '0.3.0 增加批量导入入口']);
  assert.deepEqual(parserOpts.headerPattern.exec('CI/CD：发布工作流补镜像同步')?.slice(1),
    ['CI/CD', undefined, '发布工作流补镜像同步']);
  assert.deepEqual(releaseRules[0], { breaking: true, release: 'major' });
  const level = (type: string) => releaseRules.find((rule: { type: string }) => rule.type === type)?.release;
  assert.equal(level('新增特性'), 'minor');
  assert.equal(level('问题修复'), 'patch');
  assert.equal(level('编译代码'), 'patch');
  assert.equal(level('文档修改'), 'patch');
  assert.equal(level('代码重构'), 'minor');
  assert.equal(level('CI/CD'), false);
  assert.equal(level('样式修改'), false);
  assert.equal(level('其他提交'), false);
});

test('BREAKING CHANGE footer 按 major 发版，普通代码重构仍为 minor', async () => {
  // @ts-expect-error 未提供 d.ts 的第三方 ESM 包
  const { analyzeCommits } = await import('@semantic-release/commit-analyzer');
  // @ts-expect-error 本地 mjs 配置没有 d.ts
  const { parserOpts, releaseRules } = await import('../release.config.mjs');
  const analyze = (message: string) => analyzeCommits({ parserOpts, releaseRules }, {
    commits: [{ hash: 'abc1234', message, committerDate: new Date() }],
    logger: { log() {} }, cwd: process.cwd(),
  });
  assert.equal(await analyze('代码重构：2.0.0 调整对外会话接口\n\n1.原因分析：不兼容：删除旧字段\n2.修改方法：\n1）移除旧字段\n\nBREAKING CHANGE: 删除 sessionIds，改用 sessionList'),
    'major');
  assert.equal(await analyze('代码重构：2.0.0 拆分内部模块\n\n1.原因分析：无\n2.修改方法：\n1）抽公共模块'),
    'minor');
});

test('transform 不再丢弃中文 type，并把 notes 升为 BREAKING CHANGES', () => {
  const commit = transform(
    { hash: 'abcdef1234567', type: '问题修复', subject: '修好剪辑面板 #42', notes: [{ text: '删掉旧字段' }] },
    { host: 'https://github.com', owner: 'zhileyo', repository: 'dsh-workbase' },
  );
  assert.equal(commit.type, '问题修复');
  assert.equal(commit.shortHash, 'abcdef1');
  assert.equal(commit.subject, '修好剪辑面板 [#42](https://github.com/zhileyo/dsh-workbase/issues/42)');
  assert.deepEqual(commit.notes.map(note => note.title), ['BREAKING CHANGES']);
});

test('章节按登记顺序排列，未登记的排在最后', () => {
  // writeChangelog 传进来的是分组对象，不是字符串。
  const groups = [{ title: '其他' }, { title: '自定义类型' }, { title: '问题修复' }, { title: '新功能' }];
  const titles = groups.sort(commitGroupsSort).map(group => group.title);
  assert.deepEqual(titles, ['新功能', '问题修复', '其他', '自定义类型']);
});

test('release-notes-generator 挂上 writerOpts，否则中文 type 全被 angular 的 transform 丢掉', () => {
  assert.match(config, /import \{ commitGroupsSort, transform \} from '\.\/release-notes-writer\.mjs'/);
  assert.match(config, /export const writerOpts = \{ transform, commitGroupsSort \}/);
  assert.match(config, /'@semantic-release\/release-notes-generator', \{ parserOpts, writerOpts \}/);
});

test('回填与后续发版都能真的产出 bullet（跑一遍真实插件链）', async () => {
  // 该包与本地配置都没有类型声明，这里只把它们当黑盒用。
  // @ts-expect-error 未提供 d.ts 的第三方 ESM 包
  const { generateNotes } = await import('@semantic-release/release-notes-generator');
  // @ts-expect-error 本地 mjs 配置没有 d.ts
  const { parserOpts, writerOpts } = await import('../release.config.mjs');
  const notes = await generateNotes(
    { parserOpts, writerOpts },
    {
      options: { repositoryUrl: 'https://github.com/zhileyo/dsh-workbase.git' },
      lastRelease: { gitTag: 'v1.0.0', gitHead: 'aaa' },
      nextRelease: { version: '1.1.0', gitTag: 'v1.1.0', gitHead: 'bbb', channel: null, name: 'v1.1.0', type: 'minor' },
      commits: [
        { hash: '1111111111111111111111111111111111111111', message: '新增特性：1.1.0 加帮助菜单' },
        { hash: '2222222222222222222222222222222222222222', message: '问题修复：1.1.0 修好剪贴板\n\n1.原因分析：x\n2.修改方法：y' },
        { hash: '3333333333333333333333333333333333333333', message: '文档修改：1.1.0 同步版本标记' },
      ],
      cwd: process.cwd(),
      branch: { name: 'main' },
    },
  );
  assert.match(notes, /### 新功能/);
  assert.match(notes, /### 问题修复/);
  assert.match(notes, /### 文档/);
  assert.match(notes, /加帮助菜单/);
  assert.doesNotMatch(notes, /### 自定义类型/);
});

test('发版时只把用户可感的提交写进更新弹窗，版本前缀去掉，原始 message 也能解析', () => {
  const entry = releaseNoteEntry('1.3.8', [
    { type: '问题修复', subject: '1.3.8 修好重绑定对话框' },
    { type: '文档修改', subject: '1.3.8 同步版本标记' },
    { type: '新增特性', subject: '加发布自动化' },
    { type: 'CI/CD', subject: '补镜像同步' },
  ], '2026-12-07');
  assert.deepEqual(entry.highlights, ['加发布自动化', '修好重绑定对话框']);
  // semantic-release 传给插件的是未解析提交，只有 message；不能因此退化成兜底句。
  const raw = releaseNoteEntry('1.5.0', [
    { hash: 'a', message: '新增特性：1.5.0 连接器改接宿主官方服务\n\n1.原因分析：无\n2.修改方法：x' },
    { hash: 'b', message: '文档修改：1.5.0 同步版本标记' },
    { hash: 'c', message: '问题修复：1.5.0 修好授权页自动打开' },
  ], '2026-12-16');
  assert.deepEqual(raw.highlights, ['连接器改接宿主官方服务', '修好授权页自动打开']);
  assert.equal(entry.date, '2026-12-07');
  // 只有内部改动时不留空：弹窗一条都没有会显示成「还没写更新说明」。
  assert.deepEqual(releaseNoteEntry('1.3.9', [{ type: '文档修改', subject: 'x' }], '2026-12-08').highlights,
    ['版本与依赖同步，细节见 GitHub Releases']);
  const many = Array.from({ length: 8 }, (_, index) => ({ type: '问题修复', subject: `修 ${index}` }));
  assert.equal(releaseNoteEntry('1.3.9', many, '2026-12-08').highlights.length, 5);
});

test('提交正文提供编号修改方法时逐条生成更新要点，超过上限截断', () => {
  const message = [
    '问题修复：1.5.1 修复连接器与诊断问题',
    '',
    '1.原因分析：多处回归',
    '2.修改方法：',
    '1）解析原始提交信息生成更新说明并恢复 1.5.0 文案',
    '2）官方连接器支持授权晚到自动打开与等待态',
    '3）兼容会话持久化服务新旧名称',
  ].join('\n');
  const entry = releaseNoteEntry('1.5.1', [{ hash: 'a', message }], '2026-12-17');
  assert.deepEqual(entry.highlights, [
    '解析原始提交信息生成更新说明并恢复 1.5.0 文案',
    '官方连接器支持授权晚到自动打开与等待态',
    '兼容会话持久化服务新旧名称',
  ]);
  const over = releaseNoteEntry('1.5.1', [{ hash: 'b', message: [
    '问题修复：1.5.1 很多修改', '', '1.原因分析：无', '2.修改方法：',
    ...Array.from({ length: 7 }, (_, index) => `${index + 1}）第 ${index + 1} 项`),
  ].join('\n') }], '2026-12-17');
  assert.deepEqual(over.highlights, ['第 1 项', '第 2 项', '第 3 项', '第 4 项', '第 5 项']);
});

test('发版日期写成 YYYY-MM-DD，不从 Date 的 toString 里切', () => {
  assert.equal(releaseDate([{ committerDate: new Date('2026-12-06T09:33:44Z') }]), '2026-12-06');
  assert.equal(releaseDate([{ committerDate: '2026-12-07T01:02:03Z' }]), '2026-12-07');
  assert.match(releaseDate([]), /^\d{4}-\d{2}-\d{2}$/);
});

test('新版本插到表头，同版本重跑是替换，产出能被弹窗直接读', () => {
  const base = JSON.stringify({ notes: [note('1.0.0', ['旧'])] });
  const once = withReleaseNote(base, note('1.1.0', ['新']));
  const twice = withReleaseNote(once, note('1.1.0', ['新改']));
  assert.deepEqual(parseReleaseNotes(JSON.parse(twice)).map(item => item.version), ['1.1.0', '1.0.0']);
  assert.deepEqual(parseReleaseNotes(JSON.parse(twice))[0]?.highlights, ['新改']);
  // 真实文件同构：生成出来的表头就是弹窗第一条，旧条目一条不少。
  const generated = parseReleaseNotes(JSON.parse(withReleaseNote(notesFile(), releaseNoteEntry('9.9.9', [], '2026-12-07'))));
  assert.equal(generated[0]?.version, '9.9.9');
  assert.equal(generated.length, releaseNotes.length + 1);
  assert.equal(generated.at(-1)?.version, releaseNotes.at(-1)?.version);
});
