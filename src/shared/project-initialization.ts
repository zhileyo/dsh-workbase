import { z } from 'zod';

// 保留旧内置文本，只用于精确识别未自定义的已存默认规则。
const legacyDefaultCommitRuleContent = `---
alwaysApply: true
scene: git_message
---

# Git Commit Message 规范

## 提交格式

\`\`\`text
<type>：<subject>

1.原因分析：<原因，无则填「无」>
2.修改方法：
1）<具体修改点>
2）<具体修改点>
\`\`\`

- type 后接全角冒号「：」，不空格；作用域可写为 type(scope)：subject。
- type 取「新增文件／代码重构／问题修复／编译代码／文档修改／样式修改／其他提交」，按变更主体归类。
- subject 用一句话说明目的；项目已有版本管理约定时按该约定标注版本。
- 正文固定「原因分析／修改方法」，修改点用 1）2）编号。
- 问题修复必须说明现象、影响和原因；不要使用「更新了一些文件」等模糊描述。
- 提交前检查变更与项目要求的验证结果，只暂存本次相关文件。
- 未经用户明确要求，不自动提交或推送。
`;

export const DEFAULT_COMMIT_RULE_CONTENT = legacyDefaultCommitRuleContent.replace(
  /^---\nalwaysApply: true\nscene: git_message\n---\n\n/, '',
);

/** 单个入口的文件选择：enabled 是该入口的总开关，其余是要写入的文件组。 */
const groupSchema = z.object({
  enabled: z.boolean(),
  basic: z.boolean(),
  agent: z.boolean(),
  git: z.boolean(),
  commitRules: z.boolean(),
}).strict();

/** 旧扁平格式：一套文件选择，外加「添加已有项目时补齐」开关。 */
const flatInitializationSchema = z.object({
  basic: z.boolean(),
  agent: z.boolean(),
  git: z.boolean(),
  commitRules: z.boolean(),
  commitRuleContent: z.string().max(10000),
  completeOnImport: z.boolean().default(false),
}).strict();

/** 更早的模板格式。 */
const legacyInitializationSchema = z.object({
  template: z.enum(['none', 'basic']),
  git: z.boolean(),
}).strict().refine(value => value.template !== 'none' || !value.git, '不初始化时不能启用 Git');

/** 现行格式：新建项目与添加已有项目各用一组配置，提交规则正文两组共用一份。 */
const currentInitializationSchema = z.object({
  commitRuleContent: z.string().max(10000),
  create: groupSchema,
  existing: groupSchema,
}).strict();

export type InitializationGroup = z.infer<typeof groupSchema>;
export interface GroupedInitialization {
  commitRuleContent: string;
  create: InitializationGroup;
  existing: InitializationGroup;
}

const hasFiles = (group: Omit<InitializationGroup, 'enabled'>) => group.basic || group.agent || group.git;
/** 这一组是否真的会写提交规则正文；设置页展示规则编辑框与 schema 校验都用它。 */
export const usesRules = (group: InitializationGroup) => group.enabled && group.agent && group.commitRules;
const normalizeContent = (content: string) =>
  content === legacyDefaultCommitRuleContent ? DEFAULT_COMMIT_RULE_CONTENT : content;
const groupOf = (flags: Omit<InitializationGroup, 'enabled'>, enabled: boolean): InitializationGroup => ({ enabled, ...flags });

export const projectInitializationSchema = z.union([
  currentInitializationSchema, flatInitializationSchema, legacyInitializationSchema,
]).transform((value): GroupedInitialization => {
  if ('create' in value) return { ...value, commitRuleContent: normalizeContent(value.commitRuleContent) };
  if ('basic' in value) {
    const flags = { basic: value.basic, agent: value.agent, git: value.git, commitRules: value.commitRules };
    return {
      commitRuleContent: normalizeContent(value.commitRuleContent),
      create: groupOf(flags, hasFiles(flags)),
      existing: groupOf(flags, value.completeOnImport && hasFiles(flags)),
    };
  }
  const flags = { basic: value.template === 'basic', agent: value.template === 'basic', git: value.git, commitRules: true };
  return {
    commitRuleContent: DEFAULT_COMMIT_RULE_CONTENT,
    create: groupOf(flags, hasFiles(flags)),
    existing: groupOf(flags, false),
  };
}).refine(value => (!usesRules(value.create) && !usesRules(value.existing)) || !!value.commitRuleContent.trim(),
  '请填写提交规则内容');

export type ProjectInitialization = z.infer<typeof projectInitializationSchema>;
export type ProjectInitializationInput = z.input<typeof projectInitializationSchema>;
export interface ProjectInitializationResult { created: string[]; preserved: string[] }

/** 初始化写入实际读取的字段，与入口无关；enabled 为假时整组不写盘。 */
export type ProjectFileOptions = InitializationGroup & { commitRuleContent: string };

export const groupFileOptions = (group: InitializationGroup, commitRuleContent: string): ProjectFileOptions => ({
  ...group, commitRuleContent,
});

export const defaultProjectInitialization = (): ProjectInitialization => ({
  commitRuleContent: DEFAULT_COMMIT_RULE_CONTENT,
  create: groupOf({ basic: false, agent: false, git: false, commitRules: true }, false),
  existing: groupOf({ basic: false, agent: false, git: false, commitRules: true }, false),
});
