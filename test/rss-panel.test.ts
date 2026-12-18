import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { RssArticleList, RssNavigation, RssReading, keepArticleBodies, rssGroupNameConflict } from '../src/client/RssPanel.js';
import type { RssSnapshot } from '../src/shared/rss.js';
import { setLanguage, errorText } from '../src/client/i18n.js';
import { rssReadingMarkdown } from '../src/client/rss-reading.js';

test('RSS统计短文案在中英文下按完整模板翻译', () => {
  const cases: [string, string][] = [
    ['缓存 12 篇', '12 cached articles'],
    ['缓存 12 篇 · 异常 2', '12 cached articles · 2 issues'],
    ['最近 14 天发布的已缓存文章', 'Cached articles published in the last 14 days'],
    ['最近 14 天发布的已缓存文章 · 1 个来源尚未刷新 · 异常 2', 'Cached articles published in the last 14 days · 1 feeds not refreshed yet · 2 issues'],
  ];
  try {
    setLanguage('en');
    for (const [input, expected] of cases) assert.equal(errorText(input), expected, input);
  } finally { setLanguage('zh'); }
});

const panelSource = readFileSync(new URL('../src/client/RssPanel.tsx', import.meta.url), 'utf8');
test('RSS 订阅写入与刷新后通知首页统计卡重读，不等下一轮 15 秒轮询', () => {
  assert.match(panelSource, /import \{ extensionChanged \} from '\.\/extension-summary\.js';/);
  // 只有改变订阅卡数字的两条路径要广播：扩展写（增删改订阅、import、move）与刷新（拉进新文章）。
  // 折叠、分组改名、OPML 导出不改变「最近 N 天缓存文章数」，不广播。
  assert.match(panelSource, /const value = await extensionCall<unknown>\(api, 'rss', method, input\);\s*\n\s*[^\n]*\n\s*extensionChanged\(\);/);
  assert.match(panelSource, /const value = await extensionCall<RssRefreshResult>\(api, 'rss', 'refresh', input\);\s*\n\s*[^\n]*\n\s*extensionChanged\(\);/);
  assert.equal(panelSource.match(/extensionChanged\(\)/g)?.length, 2);
});
const snapshot: RssSnapshot = {
  revision: 1, refreshing: [], recommendations: [],
  summary: { total: 1, failed: 0, enabled: 0, articles: 1, checkedAt: null },
  groups: [{ id: 'g', name: '工程', collapsed: false }],
  feeds: [{ id: 'f', name: '源', url: 'https://news.org/rss', groupId: 'g', enabled: false, trusted: false, revision: 1, installedAt: 1 }],
  articles: [{ id: 'a', feedId: 'f', key: 'k', title: '<script>title</script>', summary: '', body: '<img src=x>', url: 'javascript:evil()', publishedAt: 0, fetchedAt: 1, sequence: 1 }],
};
test('订阅列表不受统计时间范围影响，早于窗口、停用源与未知发布时间都照常显示', () => {
  const now = Date.now(), day = 86400000;
  const data = structuredClone(snapshot);
  data.feeds.push({ ...data.feeds[0]!, id: 'enabled', enabled: true });
  data.articles = [
    { ...data.articles[0]!, id: 'recent', title: '近期文章', feedId: 'enabled', publishedAt: now - day },
    { ...data.articles[0]!, id: 'older', title: '十天前文章', feedId: 'enabled', publishedAt: now - 10 * day },
    { ...data.articles[0]!, id: 'paused', title: '暂停源文章', publishedAt: now - day },
    { ...data.articles[0]!, id: 'unknown', title: '未知时间文章', feedId: 'enabled', publishedAt: 0 },
  ];
  const html = renderToStaticMarkup(createElement(RssArticleList, { snapshot: data, query: {}, onRead() {}, onFeed() {} }));
  for (const title of ['近期文章', '十天前文章', '暂停源文章', '未知时间文章']) assert.match(html, new RegExp(title));
});
test('RSS article rendering uses prototype cards, plain text and safe independent links', () => {
  const html = renderToStaticMarkup(createElement(RssArticleList, { snapshot, query: {}, onRead() {}, onFeed() {} }));
  assert.match(html, /rss-article-row/);
  assert.match(html, /rss-article-open/);
  assert.match(html, /此来源未提供摘要/);
  assert.match(html, /已暂停更新/);
  assert.doesNotMatch(html, /<script>|javascript:evil|<img/);
  const reading = renderToStaticMarkup(createElement(RssReading, { article: snapshot.articles[0]!, feed: snapshot.feeds[0] }));
  assert.doesNotMatch(reading, /<img|footer|javascript:/);
  assert.match(reading, /&lt;img/);
});
test('RSS结构正文安全渲染，首帧只有加载占位且无摘要警告', () => {
  const article = { ...snapshot.articles[0]!, body: '', summary: '摘要', url: 'https://news.org/article' };
  const loading = renderToStaticMarkup(createElement(RssReading, { article, api: { call: async () => article } as any }));
  assert.match(loading, /rss-reader-loading|aria-busy="true"/);
  assert.doesNotMatch(loading, /rss-reader-summary-note|>摘要</);
  const html = renderToStaticMarkup(createElement(RssReading, { article: { ...article, body: '正文', bodyContent: [
    { tag: 'h2', children: [{ text: '标题' }] }, { tag: 'ul', children: [{ tag: 'li', children: [{ text: '列表' }] }] },
    { tag: 'a', href: 'javascript:evil()', children: [{ text: '<script>安全文本</script>' }] },
    { tag: 'a', href: 'https://news.org/a', children: [{ text: '原链接' }] },
  ] } }));
  assert.match(html, /<h2>标题<\/h2>|<ul><li>列表<\/li><\/ul>/);
  assert.match(html, /href="https:\/\/news.org\/a"/);
  assert.doesNotMatch(html, /javascript:|<script>/);
});
test('RSS优先复用宿主Markdown渲染，文本中的HTML和Markdown不能改变阅读结构', () => {
  const content = [{ tag: 'h2' as const, children: [{ text: '标题' }] }, { tag: 'p' as const, children: [{ text: '<img src=x> [冒充链接](javascript:evil())' }] }];
  const markdown = rssReadingMarkdown(content);
  assert.match(markdown, /## 标题/);
  assert.doesNotMatch(markdown, /<img|\[冒充链接\]\(javascript:/);
  let received = '';
  const api = { renderMarkdown(text: string) { received = text; return createElement('div', { 'data-host-markdown': true }, text); } } as any;
  const html = renderToStaticMarkup(createElement(RssReading, { article: { ...snapshot.articles[0]!, bodyContent: content }, api }));
  assert.equal(received, markdown);
  assert.match(html, /data-host-markdown/);
});
test('RSS navigation preserves groups, count, compact edit and narrow Picker controls', () => {
  const html = renderToStaticMarkup(createElement(RssNavigation, {
    snapshot, groupId: undefined, feedId: '', draft: { id: 'g', value: '草稿', error: '保存失败' },
    onGroup() {}, onFeed() {}, onEdit() {}, onDraft() {}, onFinish() {}, onAdd() {},
    onAction() {}, onMove() {},
  }));
  assert.match(html, /rss-group-name/);
  assert.match(html, /data-rss-group-name="g"/);
  assert.match(html, /value="草稿"/);
  assert.match(html, /保存失败/);
  assert.match(html, /rss-mobile-source/);
  assert.match(html, /选择订阅分组/);
  assert.match(html, /1 篇/);
  assert.doesNotMatch(html, /style="[^"]*(font-size|border-radius)/);
});
test('RSS分组和来源的选中区域包含整行独立操作', () => {
  const props = { snapshot, feedId: '', onGroup() {}, onFeed() {}, onEdit() {}, onDraft() {}, onFinish() {}, onAdd() {}, onAction() {}, onMove() {} };
  const group = renderToStaticMarkup(createElement(RssNavigation, { ...props, groupId: 'g' }));
  assert.match(group, /class="rss-nav-row rss-group-heading" data-rss-selected="true"/);
  const feed = renderToStaticMarkup(createElement(RssNavigation, { ...props, groupId: 'g', feedId: 'f' }));
  assert.match(feed, /class="rss-nav-row rss-group-heading" data-rss-selected="false"/);
  assert.match(feed, /class="rss-nav-row rss-source-row" data-rss-selected="true"/);
});
test('RSS默认分组显示固定名称且没有重命名菜单', () => {
  const html = renderToStaticMarkup(createElement(RssNavigation, {
    snapshot, groupId: '', feedId: '', onGroup() {}, onFeed() {}, onEdit() {},
    onDraft() {}, onFinish() {}, onAdd() {}, onAction() {}, onMove() {},
  }));
  assert.match(html, /默认分组/);
  assert.match(html, /class="rss-group-toggle"[^>]*data-default="true"[^>]*><svg/);
  assert.doesNotMatch(html, /未分组/);
  const fixed = html.slice(html.indexOf('aria-controls="rss-children-none"'), html.indexOf('id="rss-children-none"'));
  assert.match(fixed, /默认分组/);
  assert.match(fixed, /默认分组的分组操作/);
  assert.doesNotMatch(fixed, /重命名|删除分组|双击|F2/);
  assert.ok(html.indexOf('data-rss-group-select=""') < html.indexOf('data-rss-group-select="g"'));
  const moved = renderToStaticMarkup(createElement(RssNavigation, {
    snapshot: { ...snapshot, ungroupedPosition: 1 }, feedId: '', onGroup() {}, onFeed() {}, onEdit() {},
    onDraft() {}, onFinish() {}, onAdd() {}, onAction() {}, onMove() {},
  }));
  assert.ok(moved.indexOf('data-rss-group-select="g"') < moved.indexOf('data-rss-group-select=""'));
});
test('known RSS issues follow UI language but user content remains verbatim', () => {
  setLanguage('en');
  try {
    const value = { ...snapshot, feeds: snapshot.feeds.map(feed => ({ ...feed, error: '缓存不可用，请重新刷新' })) };
    const html = renderToStaticMarkup(createElement(RssNavigation, {
      snapshot: value, feedId: '', onGroup() {}, onFeed() {}, onEdit() {}, onDraft() {},
      onFinish() {}, onAdd() {}, onAction() {}, onMove() {},
    }));
    assert.doesNotMatch(html, /title="缓存不可用/);
    assert.match(html, /源/);
    const reading = renderToStaticMarkup(createElement(RssReading, { article: { ...snapshot.articles[0]!, body: '缓存不可用，请重新刷新' } }));
    assert.match(reading, /缓存不可用，请重新刷新/, 'user body is never translated as a known error');
  } finally { setLanguage('zh'); }
});

test('轮询投影不覆盖已读到的正文，序列变化时才丢弃旧正文', () => {
  const known = [{ ...snapshot.articles[0]!, id: 'a', sequence: 1, body: '已读正文' }];
  const light = [{ ...snapshot.articles[0]!, id: 'a', sequence: 1, body: '', title: '新标题' }];
  const merged = keepArticleBodies(known, light);
  assert.equal(merged[0]!.body, '已读正文');
  assert.equal(merged[0]!.title, '新标题');
  assert.equal(keepArticleBodies(known, [{ ...light[0]!, sequence: 2 }])[0]!.body, '');
});

test('RSS 分组名保留判定按协议名与当前语言显示名同时拦截', () => {
  try {
    setLanguage('zh');
    assert.equal(rssGroupNameConflict('默认分组', [], 'g1'), true, '协议内的保留名始终拦截');
    assert.equal(rssGroupNameConflict('Default group', [], 'g1'), false, '中文界面下英文名不是保留名');
    setLanguage('en');
    assert.equal(rssGroupNameConflict('Default group', [], 'g1'), true, '英文界面下用户看到的保留名同样拦截');
    assert.equal(rssGroupNameConflict('All subscriptions', [], 'g1'), true);
    assert.equal(rssGroupNameConflict('未分组', [], 'g1'), true, '协议名跨语言始终保留');
    assert.equal(rssGroupNameConflict('技术周刊', [], 'g1'), false);
    assert.equal(rssGroupNameConflict('', [], 'g1'), true, '空名拦截');
    assert.equal(rssGroupNameConflict('同名', [{ id: 'g2', name: '同名' }], 'g1'), true, '其它分组重名拦截');
    assert.equal(rssGroupNameConflict('同名', [{ id: 'g1', name: '同名' }], 'g1'), false, '改自己名字不拦截');
  } finally { setLanguage('zh'); }
});
test('文章列表按一次小写文本匹配全部关键词，不为每个关键词重复拼接', () => {
  const feed = { id: 'f1', name: '技术周刊', groupId: undefined, enabled: true, revision: 1, url: 'https://example.org/feed' };
  const many: RssSnapshot = {
    ...snapshot,
    feeds: [feed] as any,
    articles: Array.from({ length: 200 }, (_, index) => ({
      ...(snapshot.articles[0] as any), id: `a-${index}`, sequence: index + 1,
      title: `第 ${index} 篇 需要 内容`, summary: '三个 关键词', feedId: 'f1',
    })),
  };
  const original = String.prototype.toLocaleLowerCase;
  let calls = 0;
  String.prototype.toLocaleLowerCase = function counting(this: string, ...rest: unknown[]) {
    calls += 1;
    return (original as (...args: unknown[]) => string).apply(this, rest);
  };
  try {
    const html = renderToStaticMarkup(createElement(RssArticleList, {
      snapshot: many, query: { query: '需要 三个 关键词' }, onRead() {}, onFeed() {},
    }));
    assert.equal((html.match(/rss-article-row/g) ?? []).length, 200);
    assert.ok(calls <= 205, `小写转换次数应为按文章的常数级，实际 ${calls}`);
  } finally {
    String.prototype.toLocaleLowerCase = original;
  }
});