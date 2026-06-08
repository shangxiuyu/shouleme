// 护栏纯函数单测：不调用 LLM，确定性验证"言行一致"判定逻辑。
import { detectUnbackedClaims, buildCorrectionMessage } from "../lib/agent/guardrail";

let pass = 0, fail = 0;
function check(name: string, cond: boolean) {
  if (cond) { pass++; console.log("  ✅", name); }
  else { fail++; console.log("  ❌", name); }
}

// 1. 说了"已记录"但没调 log_meal → 应判为说谎
check("声称已记录但没调 log_meal → 命中",
  detectUnbackedClaims("已记录：一个鸡蛋 69kcal", []).some(r => r.tool === "log_meal"));

// 2. 说了"已记录"且调了 log_meal → 言行一致，不命中
check("声称已记录且调了 log_meal → 不命中",
  detectUnbackedClaims("已记录：一个鸡蛋 69kcal", ["lookup_food", "log_meal"]).length === 0);

// 3. 只查了 lookup_food 就说"已记录"（正是这次的 bug）→ 命中
check("只 lookup_food 就说已记录 → 命中",
  detectUnbackedClaims("好的我来帮你记录～已记录：🥚1个鸡蛋", ["lookup_food"]).some(r => r.tool === "log_meal"));

// 4. offer 态"要帮你记录吗" → 不应命中（没声称完成）
check("offer 态『需要我帮你记录吗』→ 不命中",
  detectUnbackedClaims("这顿大概 500kcal，需要我帮你记录吗？", []).length === 0);

// 5. 说"已更新档案"但没调 update_user_profile → 命中
check("声称已更新档案但没调工具 → 命中",
  detectUnbackedClaims("好的，已帮你把香菜加入禁忌了", []).some(r => r.tool === "update_user_profile"));

// 6. 说"已更新"且调了 update_user_profile → 不命中
check("声称已更新且调了工具 → 不命中",
  detectUnbackedClaims("已帮你把目标改成1300卡", ["update_user_profile"]).length === 0);

// 7. 纯推荐回复，无任何完成声明 → 不命中
check("纯推荐无完成声明 → 不命中",
  detectUnbackedClaims("中午推荐番茄龙利鱼+杂粮饭，约420kcal", []).length === 0);

// 8. 同时漏了两个动作 → 都命中
const both = detectUnbackedClaims("已记录这餐，也已帮你更新了目标热量", []);
check("同时声称记录+更新都没调 → 命中两条", both.length === 2);

// 9. 纠正消息能正常拼出
check("纠正消息非空且含工具名",
  buildCorrectionMessage(detectUnbackedClaims("已记录", [])).includes("log_meal"));

// ── 确认流程变种：模型用确认/记录意图话术伪造草稿卡，却没调 log_meal（你截图里的现象）──

// 10. “点确认就记上”但没调 log_meal → 命中（伪造了卡片）
check("说『点确认就记上』却没调 log_meal → 命中",
  detectUnbackedClaims("这是帮你拆好的：鸡蛋69kcal，看下数量对不对，点确认就记上～", ["lookup_food"]).some(r => r.tool === "log_meal"));

// 11. “我帮你记一下/我来帮你记录…营养如下”但没调 log_meal → 命中
check("说『我帮你记一下』却没调 log_meal → 命中",
  detectUnbackedClaims("好的～我帮你记一下：一个鸡蛋约69kcal", ["lookup_food"]).some(r => r.tool === "log_meal"));
check("说『我来帮你记录…营养如下』却没调 log_meal → 命中",
  detectUnbackedClaims("我来帮你记录这颗鸡蛋，营养如下：鸡蛋69kcal", ["lookup_food"]).some(r => r.tool === "log_meal"));

// 12. 确认话术 + 真的调了 log_meal → 不命中（正常确认流程）
check("说确认话术且调了 log_meal → 不命中",
  detectUnbackedClaims("帮你拆好了，看下数量对不对，点确认就记上～", ["lookup_food", "log_meal"]).length === 0);

// 13. offer 疑问『要不要我帮你记录吗』→ 不命中（征求同意，不是动手）
check("offer 疑问『要不要帮你记录吗』→ 不命中",
  detectUnbackedClaims("这顿大概500kcal，要不要我帮你记录一下？", []).length === 0);
check("offer 疑问『需要我记录吗』→ 不命中",
  detectUnbackedClaims("需要我帮你记录吗？", []).length === 0);

console.log(`\n结果：${pass} 通过, ${fail} 失败`);
process.exit(fail ? 1 : 0);
