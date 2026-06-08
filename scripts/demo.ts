// 命令行 demo：只需 DASHSCOPE_API_KEY 即可跑通手搓 ReAct 循环。
//   npm run demo
import "dotenv/config";
import { runAgent } from "../lib/agent/loop";
import { getSnapshot } from "../lib/memory/store";

const userId = "demo";
const messages: any[] = []; // 跨轮次保留的对话历史（OpenAI 格式）

async function turn(userText: string) {
  const snapshot = getSnapshot(userId);
  console.log(`\n🧑 用户: ${userText}`);
  console.log(`   [snapshot] ${snapshot}`);
  messages.push({
    role: "user",
    content: `<user_snapshot>${snapshot}</user_snapshot>\n\n${userText}`,
  });
  const answer = await runAgent(messages, { userId });
  console.log(`🤖 瘦了: ${answer}`);
}

async function main() {
  await turn("我早上吃了两个鸡蛋和一杯牛奶（约250ml）");
  await turn("中午我在公司附近吃，有什么推荐吗？");
  await turn("我最近两天吃得怎么样？有什么要注意的？");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
