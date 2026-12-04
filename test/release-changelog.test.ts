import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { commitGroupsSort, sectionOf, transform } from '../release-notes-writer.mjs';

const config = readFileSync(new URL('../release.config.mjs', import.meta.url), 'utf8');

test('中文 type 归到对应章节，英文别名也认，未登记的保持原样', () => {
  assert.equal(sectionOf('新增文件'), '新功能');
  assert.equal(sectionOf('问题修复'), '问题修复');
  assert.equal(sectionOf('代码重构'), '代码重构');
  assert.equal(sectionOf('编译代码'), '编译与依赖');
  assert.equal(sectionOf('文档修改'), '文档');
  assert.equal(sectionOf('样式修改'), '样式');
  assert.equal(sectionOf('chore'), '其他');
  assert.equal(sectionOf('自定义类型'), '自定义类型');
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
        { hash: '1111111111111111111111111111111111111111', message: '新增文件：1.1.0 加帮助菜单' },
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
