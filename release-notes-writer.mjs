/**
 * CHANGELOG 与 GitHub Release 正文的分组规则。
 *
 * 默认 preset 是 conventional-changelog-angular，它的 writer.transform 只认
 * feat / fix / perf / docs … 这套英文 type，其余一律 `return undefined`；本仓库按
 * `.agents/rules/git-commit-message.md` 用中文 type，于是每个版本只剩标题、0 条 bullet。
 * 这里保留 angular 的模板、分组与排序，只替换 transform：按中文 type 归组，
 * 没有登记过的 type 原样成组，不静默丢条目。
 */

/** type → 章节标题；顺序即 CHANGELOG 里的呈现顺序。 */
export const SECTIONS = [
  ['新增特性', '新功能'],
  ['问题修复', '问题修复'],
  ['代码重构', '代码重构'],
  ['编译代码', '编译与依赖'],
  ['CI/CD', 'CI/CD'],
  ['文档修改', '文档'],
  ['样式修改', '样式'],
  ['其他提交', '其他'],
];

const titleOf = type => SECTIONS.find(([name]) => name === type)?.[1] ?? type;
const rank = title => {
  const index = SECTIONS.findIndex(([, section]) => section === title);
  return index < 0 ? SECTIONS.length : index;
};

/** 历史 type（英文旧提交与旧「新增文件」）归到对应章节，不让旧提交单独成组。 */
const ALIASES = {
  feat: '新功能',
  新增文件: '新功能',
  fix: '问题修复',
  refactor: '代码重构',
  build: '编译与依赖',
  ci: 'CI/CD',
  deps: '编译与依赖',
  docs: '文档',
  style: '样式',
  chore: '其他',
  test: '其他',
};

/** 未登记的 type 保留原文，作为独立章节排在有章节之后。 */
export const sectionOf = type => ALIASES[type] ?? titleOf(type);

export const commitGroupsSort = (left, right) => rank(left.title) - rank(right.title)
  || String(left.title).localeCompare(String(right.title));

const SHORT_HASH_LENGTH = 7;

/** 与 angular 的 transform 输出同形，供 writeChangelog 的模板直接取值。 */
export function transform(commit, context) {
  const notes = (commit.notes ?? []).map(note => ({ ...note, title: 'BREAKING CHANGES' }));
  const issues = [];
  let subject = commit.subject;
  const link = context.repository ? `${context.host ?? 'https://github.com'}/${context.owner}/${context.repository}` : context.repoUrl;
  if (typeof subject === 'string' && link) {
    subject = subject.replace(/#([0-9]+)/g, (match, issue) => { issues.push(issue); return `[#${issue}](${link}/issues/${issue})`; });
  }
  return {
    notes,
    type: commit.type ? sectionOf(commit.type) : undefined,
    scope: commit.scope === '*' ? '' : commit.scope,
    shortHash: typeof commit.hash === 'string' ? commit.hash.substring(0, SHORT_HASH_LENGTH) : commit.shortHash,
    subject,
    references: (commit.references ?? []).filter(reference => !issues.includes(reference.issue)),
  };
}
