// 服务端保存每个用户的对话原文（含 tool_result 等）。
// 内存版（重启清空）；要持久化可换成本地 SQLite。
const sessions = new Map<string, any[]>();

export function getTranscript(userId: string): any[] {
  if (!sessions.has(userId)) sessions.set(userId, []);
  return sessions.get(userId)!;
}

/** 清空某用户的对话历史（重置档案体验新用户引导时调用，避免旧对话污染开场）。 */
export function clearTranscript(userId: string) {
  sessions.set(userId, []);
}
