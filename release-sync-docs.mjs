/**
 * semantic-release 本地插件：把新版本号同步进开发日志的「当前状态」，
 * 并把本次发版的用户可感提交追加进更新弹窗的文案表（`src/shared/release-notes.json`）。
 *
 * 五条设计约束：
 * 1. 只改现状，不改历史——开发日志的按日期条目是当时的记录，改写它们等于篡改证据，
 *    所以 `.agents/notes/dev-log.md` 只在「## 日志」分界之前替换。
 * 2. 不写死哈希：本地打包的 SHA-256 与 registry 上的 tarball 不一定逐字节相同
 *    （gzip 头含时间戳），改为指向 registry 的 integrity。
 * 3. 正则完全匹配不到才抛错，让整次发版中止——文档版本与 registry 不一致比不发版更糟。
 *    但「已经写成本次版本」属于幂等：文档先于发版就写成目标版本时，替换后文本不变，
 *    这种情况不能报未命中，否则发版在 publish 之前就中止（1.0.0 首次发版即卡在这里）。
 *    因此每条规则的正则都要同时匹配「首次改写」和「已改写过」两种形态。
 * 4. README 不参与同步：安装命令用 `<版本>` 占位，版本字面量已从 README 移除，
 *    发版只改开发日志，少一处漂移。
 * 5. 更新弹窗的文案由本次发版的提交生成：只取用户可感的类型，只追加到表头，不动旧条目；
 *    同版本重复执行时替换而不是再插一条，人工润色过的旧文案不会被发版覆盖。
 */
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { parserOpts } from './release.config.mjs';

const root = new URL('./', import.meta.url);
const file = name => fileURLToPath(new URL(name, root));

/** 开发日志中「现状」与「历史」的分界标题。 */
const HISTORY_HEADING = '\n## 日志';

const INTEGRITY_HINT = version => `（完整性校验用 \`npm view dsh-workbase@${version} dist.integrity\`）`;

/** 更新弹窗的文案表：版本号、日期与用户可感的要点，发版时自动追加。 */
const NOTES_FILE = 'src/shared/release-notes.json';
/** 单条版本的要点上限，与 `src/shared/release-notes.ts` 的 RELEASE_NOTE_LIMIT 同量级。 */
const HIGHLIGHTS_LIMIT = 5;
/** 只有这几类提交进弹窗；文档、编译、CI/CD 与样式属于内部改动，写进去只是噪声。旧「新增文件」兼容历史提交。 */
const NOTE_TYPES = ['新增特性', '新增文件', '问题修复', '代码重构'];

/**
 * semantic-release 传给插件的原始提交只有 message，没有解析后的 type／subject；
 * 测试替身可能直接给已解析字段，两种形状都接受，否则发版会静默落入兜底文案。
 */
function headerOf(commit) {
  if (typeof commit?.type === 'string' && typeof commit?.subject === 'string')
    return { type: commit.type, subject: commit.subject };
  const message = typeof commit?.message === 'string' ? commit.message : '';
  const line = message.split(/\r?\n/, 1)[0] ?? '';
  const match = parserOpts.headerPattern.exec(line);
  return match ? { type: match[1], subject: match[3] } : undefined;
}

/**
 * 提交正文按约定写「2.修改方法：」后跟 `1）2）` 编号项时，优先把这些用户可感修改点
 * 逐条收进更新弹窗；没有编号项再退回提交标题。避免一条汇总提交只能生成一句笼统说明。
 */
function highlightsOf(commit) {
  const message = typeof commit?.message === 'string' ? commit.message : '';
  const items = [];
  if (message) {
    const lines = message.split(/\r?\n/).slice(1);
    let inMethod = false;
    for (const line of lines) {
      const trimmed = line.trim();
      if (/^2[.、]\s*修改方法\s*[：:]?/.test(trimmed)) { inMethod = true; continue; }
      if (inMethod && /^[123][.、]\s*(?:原因分析|修改方法)/.test(trimmed)) { inMethod = false; continue; }
      if (!inMethod) continue;
      const match = /^(?:\d+[）)]|[（(]\d+[）)])\s*(.+)$/.exec(trimmed);
      if (match?.[1]) items.push(match[1].trim());
    }
  }
  return items.length > 0 ? items : [String(headerOf(commit)?.subject ?? '').replace(/^v?\d+\.\d+\.\d+\s*/, '').trim()];
}

/** 提交标题常带版本号前缀（`1.3.7 修好…`），进弹窗前去掉；没有可感提交时给一句兜底。 */
export function releaseNoteEntry(version, commits, date) {
  const highlights = [];
  for (const type of NOTE_TYPES) for (const raw of commits ?? []) {
    const commit = headerOf(raw);
    if (commit?.type !== type) continue;
    for (const item of highlightsOf(raw)) {
      if (item && !highlights.includes(item)) highlights.push(item);
    }
  }
  return {
    version,
    date,
    highlights: highlights.length > 0 ? highlights.slice(0, HIGHLIGHTS_LIMIT) : ['版本与依赖同步，细节见 GitHub Releases'],
  };
}

/**
 * 发版日期：取本次发版最新提交的提交时间，取不到才用当天，统一 `YYYY-MM-DD`。
 * semantic-release 传进来的 committerDate 是 Date 对象，`String(date).slice(0, 10)` 会写成「Sun Dec 06」。
 */
export function releaseDate(commits) {
  const stamp = commits?.[0]?.committerDate;
  return (stamp instanceof Date ? stamp.toISOString() : String(stamp ?? new Date().toISOString())).slice(0, 10);
}

/** 新条目永远在表头；同版本重跑替换原条目，不会重复插一条。 */
export function withReleaseNote(text, entry) {
  const data = JSON.parse(text);
  const list = Array.isArray(data) ? data : data?.notes ?? [];
  const notes = [entry, ...list.filter(note => note?.version !== entry.version)];
  return `${JSON.stringify(Array.isArray(data) ? notes : { ...data, notes }, null, 2)}\n`;
}

/** @returns {{file: string, scope: 'all'|'current', pattern: RegExp, replacement: string, label: string}[]} */
const rules = version => [
  {
    file: '.agents/notes/dev-log.md',
    scope: 'current',
    pattern: /当前源码与本地包为 `\d+\.\d+\.\d+`/,
    replacement: `当前源码与本地包为 \`${version}\``,
    label: '当前源码与本地包版本',
  },
  {
    file: '.agents/notes/dev-log.md',
    scope: 'current',
    pattern: /当前版本 `\d+\.\d+\.\d+`/,
    replacement: `当前版本 \`${version}\``,
    label: '当前版本',
  },
  {
    file: '.agents/notes/dev-log.md',
    scope: 'current',
    pattern: /dsh-workbase-\d+\.\d+\.\d+\.tgz/g,
    replacement: `dsh-workbase-${version}.tgz`,
    label: '安装包名',
  },
  {
    file: '.agents/notes/dev-log.md',
    scope: 'current',
    pattern:
      /（(?:SHA-256 `[0-9a-f]{64}`|完整性校验用 `npm view dsh-workbase@\d+\.\d+\.\d+ dist\.integrity`)）/,
    replacement: INTEGRITY_HINT(version),
    label: '哈希说明',
  },
];

/** 把开发日志切成「现状」与「历史」两段，历史段原样返回。 */
function splitCurrentState(text) {
  const at = text.indexOf(HISTORY_HEADING);
  if (at === -1) {
    throw new Error(`[sync-docs] 开发日志缺少「${HISTORY_HEADING.trim()}」分界，无法安全改写。`);
  }
  return [text.slice(0, at), text.slice(at)];
}

export async function prepare(_pluginConfig, { nextRelease, commits }) {
  const version = nextRelease.version;
  /** @type {Map<string, string>} */
  const pending = new Map();

  for (const { file: name, scope, pattern, replacement, label } of rules(version)) {
    const text = pending.get(name) ?? (await readFile(file(name), 'utf8'));
    const [head, tail] = scope === 'current' ? splitCurrentState(text) : [text, ''];
    const nextHead = head.replace(pattern, replacement);

    // 去掉 g 标志做纯匹配判定：带 g 的 test() 会推进 lastIndex，重复调用结果不稳定。
    if (!new RegExp(pattern.source, pattern.flags.replace('g', '')).test(head)) {
      throw new Error(
        `[sync-docs] ${name} 未命中「${label}」，无法写入版本 ${version}。请先核对文档标记。`,
      );
    }
    pending.set(name, nextHead + tail);
  }

  // 更新弹窗的文案：日期取本次发版最新提交的提交时间，取不到才用当天。
  const notesText = pending.get(NOTES_FILE) ?? (await readFile(file(NOTES_FILE), 'utf8'));
  pending.set(NOTES_FILE, withReleaseNote(notesText, releaseNoteEntry(version, commits, releaseDate(commits))));

  for (const [name, text] of pending) {
    await writeFile(file(name), text);
  }

  console.log(`[sync-docs] 已把 ${version} 写入开发日志当前状态与更新弹窗文案`);
}
