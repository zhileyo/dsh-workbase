// 带上导入属性才能被 Node ESM 与 esbuild 同时接受；JSON 是唯一数据源，文案改动不需要碰代码。
import data from './release-notes.json' with { type: 'json' };

/** 一条版本文案：只写用户可感的变化，不重复 CHANGELOG 的逐提交记录。 */
export interface ReleaseNote { version: string; date: string; highlights: readonly string[] }
/** 弹窗里直接展开的版本数；更早的版本进「查看全部版本」。 */
export const RELEASE_NOTE_LIMIT = 5;
/** 完整台账在仓库里，弹窗只放最近几条，剩下的指过去。 */
export const CHANGELOG_URL = 'https://github.com/zhileyo/dsh-workbase/blob/main/CHANGELOG.md';
/** 问题反馈表单；表单一改只动这一处。 */
export const FEEDBACK_URL = 'https://my.feishu.cn/share/base/form/shrcnNazebJiMw5LWd7jpe9SGge';

const text = (value: unknown) => typeof value === 'string' && value.trim() ? value.trim() : '';
const points = (value: unknown) => Array.isArray(value)
  ? value.map(text).filter(point => point.length > 0)
  : [];

// 顶层既接受 { notes: [...] }，也接受裸数组：这份文件由人来换，多一种形状就少一次「换完变空白」。
export const parseReleaseNotes = (value: unknown): readonly ReleaseNote[] => {
  const list = Array.isArray(value) ? value : (value as { notes?: unknown } | null)?.notes;
  if (!Array.isArray(list)) return [];
  return list.flatMap((entry) => {
    const item = entry as { version?: unknown; date?: unknown; highlights?: unknown } | null;
    const version = text(item?.version);
    const highlights = points(item?.highlights);
    if (!version || !highlights.length) return [];
    return [{ version, date: text(item?.date), highlights }];
  });
};

/** 全部版本文案，已按版本倒序；弹窗只取前几条，其余交给完整台账。 */
export const releaseNotes: readonly ReleaseNote[] = parseReleaseNotes(data);
export const visibleReleaseNotes = () => releaseNotes.slice(0, RELEASE_NOTE_LIMIT);
export const releaseNoteOverflow = releaseNotes.length > RELEASE_NOTE_LIMIT;
