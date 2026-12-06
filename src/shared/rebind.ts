import { z } from 'zod';

/** 「迁移到新目录」预览：项目身份与待办不变；目录不存在时创建并把项目文件搬过去。 */
export const rebindPreviewSchema = z.object({
  token: z.string().min(1),
  projectId: z.string().min(1),
  from: z.string(),
  to: z.string(),
  sessions: z.number().int().nonnegative(),
  todos: z.number().int().nonnegative(),
  create: z.boolean(),
  blockers: z.array(z.string()),
}).strict();
export type RebindPreview = z.infer<typeof rebindPreviewSchema>;

export const rebindResultSchema = z.object({
  projectId: z.string().min(1),
  path: z.string(),
  workspaceId: z.string().min(1),
}).strict();
export type RebindResult = z.infer<typeof rebindResultSchema>;
