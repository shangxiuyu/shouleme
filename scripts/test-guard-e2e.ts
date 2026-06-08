// 端到端确定性测试：用脚本化的假 LLM 验证护栏在主循环里真的能拦住"说谎"并强制补做。
// 不依赖真实模型（不烧 token、结果稳定），证明的是机制本身。
import "dotenv/config";
import { __setClientForTest } from "../lib/llm";
import { runAgentStream } from "../lib/agent/loop";
import { getProfile, getTodayLog, logMeal } from "../lib/memory/store";

const userId = "test-guard-e2e";

// 构造一个 OpenAI 兼容的流式 chunk 序列。
function streamOf(chunks: any[]) {
  return {
    async *[Symbol.asyncIterator]() {
      for (const c of chunks) yield c;
    },
  };
}
function textChunk(s: string) {
  return { choices: [{ delta: { content: s } }] };
}
function toolChunk(name: string, args: object) {
  return {
    choices: [{ delta: { tool_calls: [{ index: 0, id: "call_" + name, function: { name, arguments: JSON.stringify(args) } }] } }],
  };
}

// 脚本化假 client：按调用次序返回预设的流。
function fakeClient(scripts: any[][]) {
  let n = 0;
  return {
    chat: {
      completions: {
        create: async () => streamOf(scripts[n++] ?? [textChunk("（脚本耗尽）")]),
      },
    },
  };
}

async function drain(messages: any[]) {
  const tools: string[] = [];
  const events: string[] = [];
  let text = "";
  for await (const ev of runAgentStream(messages, { userId })) {
    events.push(ev.type);
    if (ev.type === "step") tools.push((ev as any).name);
    if (ev.type === "text") text += (ev as any).delta;
    if (ev.type === "reset") text = ""; // 模拟前端：reset 清空已流式文本
  }
  return { tools, events, text };
}

let pass = 0, fail = 0;
function check(name: string, cond: boolean, extra = "") {
  if (cond) { pass++; console.log("  ✅", name); }
  else { fail++; console.log("  ❌", name, extra); }
}

async function main() {
  // 直接建一行档案（updateProfile 只做 UPDATE，对不存在的用户会 no-op）
  const Database = require("better-sqlite3");
  const seedDb = new Database("data/shoule.db");
  seedDb.prepare("DELETE FROM meals WHERE user_id=?").run(userId);
  seedDb.prepare("DELETE FROM profiles WHERE user_id=?").run(userId);
  seedDb.prepare(
    `INSERT INTO profiles (user_id,name,occupation,height_cm,weight_kg,age,sex,activity,goal,target_kcal,taboos,preferences,updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`
  ).run(userId, "测", "测试", 170, 68, 28, "male", "light", "lose", 1500, "[]", "[]", new Date().toISOString());
  seedDb.close();

  // ── 场景 A：确认流下，模型谎称"已记录"应被护栏拦下。
  // 注意新机制：log_meal 只生成草稿、永不落库（真正写入在用户点确认后的 /api/meal/confirm），
  // 所以护栏永远不把 log_meal 计为"做过记录"——模型一旦说"已记录"必被纠正，改成请用户确认的语气。 ──
  {
    const before = getTodayLog(userId).meals.length;
    __setClientForTest(fakeClient([
      // 第1轮：谎称已记录（致命 bug 的样子）
      [textChunk("好的～已记录：一个鸡蛋 69kcal，今日已摄入 69kcal！")],
      // 第2轮（被护栏强制后）：生成待确认草稿
      [toolChunk("log_meal", { meal_type: "snack", items: [{ name: "鸡蛋", grams: 50, kcal: 69, protein_g: 6.4, carb_g: 0.8, fat_g: 4.5 }] })],
      // 第3轮：改成请用户确认的语气（不再说"已记录"）
      [textChunk("这是帮你拆好的一个鸡蛋（50g，69kcal），看下数量对不对，点确认就记上～")],
    ]));
    const r = await drain([{ role: "user", content: "我吃了一个鸡蛋" }]);
    const after = getTodayLog(userId).meals.length;
    check("A1 护栏触发了 reset（丢弃假声明）", r.events.includes("reset"));
    check("A2 重跑后调用了 log_meal 出草稿", r.tools.includes("log_meal"));
    check("A3 草稿阶段不落库（确认才入库）", after === before, `${before}->${after}`);
    check("A4 最终文本是请确认语气、不含'已记录'", r.text.includes("确认") && !/已记录|已摄入/.test(r.text));
  }

  // ── 场景 B：update_user_profile（提示词原修复从没覆盖的场景，护栏照样兜住）──
  {
    __setClientForTest(fakeClient([
      // 第1轮：谎称已把香菜加进禁忌，却没调工具
      [textChunk("好的，已帮你把香菜加入禁忌了～")],
      // 第2轮：被护栏强制后真正调 update_user_profile
      [toolChunk("update_user_profile", { taboos: ["香菜"] })],
      // 第3轮：收口
      [textChunk("已更新：香菜已加入你的禁忌 ✅")],
    ]));
    const r = await drain([{ role: "user", content: "我不吃香菜，帮我记一下" }]);
    const taboos = getProfile(userId)?.taboos ?? [];
    check("B1 护栏触发了 reset", r.events.includes("reset"));
    check("B2 最终真的调用了 update_user_profile", r.tools.includes("update_user_profile"));
    check("B3 档案里真的写入了香菜禁忌", taboos.includes("香菜"), JSON.stringify(taboos));
  }

  // ── 场景 C：模型如实只是"提供建议"，没声称完成动作 → 护栏不应误伤 ──
  {
    __setClientForTest(fakeClient([
      [textChunk("中午推荐番茄龙利鱼+杂粮饭，约420kcal，要不要我帮你记录？")],
    ]));
    const r = await drain([{ role: "user", content: "中午吃点啥" }]);
    check("C1 无完成声明时不触发 reset（不误伤）", !r.events.includes("reset"));
    check("C2 正常一轮收口", r.events.includes("done"));
  }

  // ── 场景 D：确认入库路径本身能真正落库（模拟用户点「确认入库」→ /api/meal/confirm 调 logMeal）──
  {
    const before = getTodayLog(userId).meals.length;
    const res = logMeal(userId, { meal_type: "snack", items: [{ name: "鸡蛋", grams: 50, kcal: 69, protein_g: 6.4, carb_g: 0.8, fat_g: 4.5 }] });
    const after = getTodayLog(userId).meals.length;
    check("D1 确认入库后 saved=true", (res as any).saved === true);
    check("D2 确认入库后数据库真的新增一餐", after === before + 1, `${before}->${after}`);
  }

  // ── 场景 E：复现你截图里的现象——模型用"点确认就记上"这类确认话术在文字里
  // 伪造草稿卡，却没调 log_meal（所以前端没出确认按钮卡）。护栏应拦下、强制补出真卡。 ──
  {
    __setClientForTest(fakeClient([
      // 第1轮：只查营养，然后用确认话术手写清单冒充卡片（没调 log_meal）
      [textChunk("好的～我帮你记一下：🥚 一个鸡蛋约 69kcal。看下数量对不对，点确认就记上～")],
      // 第2轮（被护栏强制后）：真正调 log_meal 出草稿卡
      [toolChunk("log_meal", { meal_type: "snack", items: [{ name: "鸡蛋", grams: 50, kcal: 69, protein_g: 6.4, carb_g: 0.8, fat_g: 4.5 }] })],
      // 第3轮：引导确认（卡片已出现）
      [textChunk("看下数量对不对，点确认就记上～")],
    ]));
    const r = await drain([{ role: "user", content: "我吃了一个鸡蛋" }]);
    check("E1 确认话术伪造卡片被护栏拦下（reset）", r.events.includes("reset"));
    check("E2 重跑后真的调用了 log_meal 出卡片", r.tools.includes("log_meal"));
    check("E3 全程出现了 meal 草稿卡事件", r.events.includes("meal"));
  }

  console.log(`\n结果：${pass} 通过, ${fail} 失败`);
  // 清理本测试用户数据
  const cleanDb = new Database("data/shoule.db");
  cleanDb.prepare("DELETE FROM meals WHERE user_id=?").run(userId);
  cleanDb.prepare("DELETE FROM profiles WHERE user_id=?").run(userId);
  cleanDb.close();
  process.exit(fail ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
