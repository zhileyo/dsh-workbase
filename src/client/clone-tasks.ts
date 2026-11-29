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

/** 克隆已用秒数：起始时刻由服务端给出，客户端只做换算，避免各视图各记一套时间。 */
export function cloneElapsedSeconds(task: CloneTask, now: number): number {
  return task.startedAt > 0 ? Math.max(0, Math.round((now - task.startedAt) / 1000)) : 0;
}

/** 进行中文案：有计数行时报百分比，同时带已用秒数，让「在跑」和「卡住」能分开。 */
export function cloneStatusText(task: CloneTask, now: number): string {
  if (task.phase === 'registering') return '克隆完成，正在登记项目';
  const head = task.progress === null ? '正在克隆' : `正在克隆 ${task.progress}%`;
  return `${head} · 已用 ${cloneElapsedSeconds(task, now)} 秒`;
}

/** git 最后一行输出：首页占位卡与进度 Toast 共用同一份裁剪口径。 */
export function cloneDetailText(task: CloneTask, limit = 120): string {
  return task.message ? task.message.slice(0, limit) : '';
}