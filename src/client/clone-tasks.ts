import type { CloneTask } from '../shared/model.js';

/** 克隆任务结束后转成一次提示文案；进行中与登记中不提示。 */
export function cloneCompletedMessages(seen: Set<string>, tasks: CloneTask[] | undefined): string[] {
  const messages: string[] = [];
  for (const task of tasks ?? []) {
    if (task.phase === 'cloning' || task.phase === 'registering' || seen.has(task.id)) continue;
    seen.add(task.id);
    messages.push(task.phase === 'done'
      ? `${task.name} 已克隆并添加${task.message ? `，${task.message}` : ''}`
      : task.phase === 'cancelled' ? `已取消克隆 ${task.name}`
        : `克隆 ${task.name} 失败${task.message ? `：${task.message}` : ''}`);
  }
  return messages;
}

/** 有任务在克隆或登记时为真：首页要缩短轮询间隔。 */
export function cloneInProgress(tasks: CloneTask[] | undefined) {
  return (tasks ?? []).some(task => task.phase === 'cloning' || task.phase === 'registering');
}
