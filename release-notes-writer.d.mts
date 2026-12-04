/** `release-notes-writer.mjs` 的类型声明，供 test 在 strict + NodeNext 下直接 import。 */

export interface ChangelogReference {
  issue: string;
  owner?: string;
  repository?: string;
}

export interface ChangelogCommit {
  hash?: string;
  shortHash?: string;
  type?: string;
  scope?: string;
  subject?: string;
  header?: string;
  notes?: { text: string; title?: string }[];
  references?: ChangelogReference[];
}

export interface ChangelogContext {
  host?: string;
  owner?: string;
  repository?: string;
  repoUrl?: string;
  version?: string;
  date?: string;
  previousTag?: string;
  currentTag?: string;
}

export declare const SECTIONS: readonly (readonly [string, string])[];
export declare function sectionOf(type: string): string;
export declare function commitGroupsSort(
  left: { title?: string },
  right: { title?: string },
): number;
export declare function transform(commit: ChangelogCommit, context: ChangelogContext): {
  notes: { text: string; title?: string }[];
  type: string | undefined;
  scope: string | undefined;
  shortHash: string | undefined;
  subject: string | undefined;
  references: ChangelogReference[];
};
