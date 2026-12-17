import { z } from 'zod';

/** 单个入口的文件选择：enabled 是该入口的总开关，其余是要写入的文件组。 */
const groupSchema = z.object({
  enabled: z.boolean(),
  basic: z.boolean(),
  agent: z.boolean(),
  git: z.boolean(),
}).strict();

/** 旧版本带提交规则开关的分组；读取时丢弃 commitRules，不再生成提交规则文件。 */
const legacyGroupSchema = z.object({
  enabled: z.boolean(),
  basic: z.boolean(),
  agent: z.boolean(),
  git: z.boolean(),
  commitRules: z.boolean().optional(),
}).strict();

/** 现行格式：新建项目与添加已有项目各用一组配置。 */
const currentInitializationSchema = z.object({
  create: groupSchema,
  existing: groupSchema,
}).strict();

/** 带共享提交规则正文的上一版当前格式。 */
const legacyCurrentInitializationSchema = z.object({
  commitRuleContent: z.string().max(10000).optional(),
  create: legacyGroupSchema,
  existing: legacyGroupSchema,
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

export type InitializationGroup = z.infer<typeof groupSchema>;
export interface GroupedInitialization {
  create: InitializationGroup;
  existing: InitializationGroup;
}

const hasFiles = (group: Omit<InitializationGroup, 'enabled'>) => group.basic || group.agent || group.git;
const groupOf = (flags: Omit<InitializationGroup, 'enabled'>, enabled: boolean): InitializationGroup => ({ enabled, ...flags });
const stripGroup = (group: z.infer<typeof legacyGroupSchema>): InitializationGroup =>
  groupOf({ basic: group.basic, agent: group.agent, git: group.git }, group.enabled);

export const projectInitializationSchema = z.union([
  currentInitializationSchema, legacyCurrentInitializationSchema, flatInitializationSchema, legacyInitializationSchema,
]).transform((value): GroupedInitialization => {
  if ('create' in value) return { create: stripGroup(value.create), existing: stripGroup(value.existing) };
  if ('basic' in value) {
    const flags = { basic: value.basic, agent: value.agent, git: value.git };
    return {
      create: groupOf(flags, hasFiles(flags)),
      existing: groupOf(flags, value.completeOnImport && hasFiles(flags)),
    };
  }
  const flags = { basic: value.template === 'basic', agent: value.template === 'basic', git: value.git };
  return { create: groupOf(flags, hasFiles(flags)), existing: groupOf(flags, false) };
});

export type ProjectInitialization = z.infer<typeof projectInitializationSchema>;
export type ProjectInitializationInput = z.input<typeof projectInitializationSchema>;
export interface ProjectInitializationResult { created: string[]; preserved: string[] }

/** 初始化写入实际读取的字段，与入口无关；enabled 为假时整组不写盘。 */
export type ProjectFileOptions = InitializationGroup;

export const groupFileOptions = (group: InitializationGroup): ProjectFileOptions => ({ ...group });

export const defaultProjectInitialization = (): ProjectInitialization => ({
  create: groupOf({ basic: false, agent: false, git: false }, false),
  existing: groupOf({ basic: false, agent: false, git: false }, false),
});
