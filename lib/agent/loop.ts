// 手搓的 ReAct 主循环（OpenAI / DashScope 格式，流式）：推理 → tool_calls → tool 结果 → … → Final Answer
import { getProfile, getTodayLog, isProfileComplete } from "../memory/store";
import { getClient } from "../llm";
import { MODEL, SYSTEM } from "./config";
import { dispatch, TOOLS } from "./tools";
import { detectUnbackedClaims, buildCorrectionMessage } from "./guardrail";
import type { AgentCtx } from "./types";

const MAX_ITERS = 6;
const MAX_CORRECTIONS = 2; // 言行一致护栏最多强制纠正几次，防死循环

export type AgentEvent =
  | { type: "step"; name: string }
  | { type: "text"; delta: string }
  | { type: "reset" } // 让前端丢弃当前这条 agent 消息已流式的文本（护栏拦下假声明后重写）
  | { type: "meal"; data: any }
  | { type: "recommend"; data: any }
  | { type: "profile"; data: any } // 档案被 update_user_profile 改动后，推最新档案给前端同步
  | { type: "today"; data: any }
  | { type: "done" };

/** 流式跑一轮 ReAct，逐个 yield 事件。messages 会被原地追加（OpenAI 格式）。 */
export async function* runAgentStream(
  messages: any[],
  ctx: AgentCtx
): AsyncGenerator<AgentEvent> {
  const client = getClient();

  const toolsCalledThisRun: string[] = []; // 整轮会话累计调过的工具，供护栏判定
  let corrections = 0; // 已强制纠正次数
  let onboardingFixes = 0; // 建档落库兜底已强制几次，防死循环

  // 本轮开始时档案是否还不完整——只有"建档进行中"才需要给落库兜底。
  // 建档收尾的话术（"每日目标大概是X / 我们开始吧"）正好不触发 update_user_profile 的
  // 完成态护栏，模型一旦忘了调工具，档案会静默丢失，这里加一道确定性兜底。
  const onboardingAtStart = !isProfileComplete(getProfile(ctx.userId));

  for (let i = 0; i < MAX_ITERS; i++) {
    const stream: any = await client.chat.completions.create({
      model: MODEL,
      messages: [{ role: "system", content: SYSTEM }, ...messages],
      tools: TOOLS,
      max_tokens: 2000,
      stream: true,
    } as any);

    let content = "";
    const toolCalls: any[] = []; // 按 index 累积流式 tool_call 片段

    for await (const chunk of stream) {
      const delta = chunk.choices?.[0]?.delta;
      if (!delta) continue;
      if (delta.content) {
        content += delta.content;
        yield { type: "text", delta: delta.content };
      }
      if (delta.tool_calls) {
        for (const tc of delta.tool_calls) {
          const idx = tc.index ?? 0;
          if (!toolCalls[idx]) {
            toolCalls[idx] = { id: tc.id ?? "", type: "function", function: { name: "", arguments: "" } };
          }
          if (tc.id) toolCalls[idx].id = tc.id;
          if (tc.function?.name) toolCalls[idx].function.name += tc.function.name;
          if (tc.function?.arguments) toolCalls[idx].function.arguments += tc.function.arguments;
        }
      }
    }

    // 回写 assistant 消息（含 tool_calls，多轮必须保留）
    const calls = toolCalls.filter(Boolean);
    const assistantMsg: any = { role: "assistant", content };
    if (calls.length) assistantMsg.tool_calls = calls;
    messages.push(assistantMsg);

    if (!calls.length) {
      // 言行一致护栏：模型准备收口时，若回复声称做了某副作用动作（已记录/已更新…）
      // 却没在整轮里真正调用对应工具，则判定为"说了没做"，强制它再跑一轮真正去调。
      const missing = detectUnbackedClaims(content, toolsCalledThisRun);
      if (missing.length && corrections < MAX_CORRECTIONS) {
        corrections++;
        yield { type: "reset" }; // 让前端丢弃刚流式出来的假声明文本
        messages.push({
          role: "user",
          content: `[系统校验] ${buildCorrectionMessage(missing)}`,
        });
        continue; // 不收口，回到循环顶部重跑
      }
      // 建档落库兜底：本轮起步还没建档，模型却要收口、整轮又没调过 update_user_profile，
      // 说明它问完信息却没把档案写库（档案会静默丢失）。强制它先落库再收尾。
      if (
        onboardingAtStart &&
        !toolsCalledThisRun.includes("update_user_profile") &&
        !isProfileComplete(getProfile(ctx.userId)) &&
        onboardingFixes < MAX_CORRECTIONS
      ) {
        onboardingFixes++;
        yield { type: "reset" }; // 丢弃这条"我们开始吧"——档案还没真正存上
        messages.push({
          role: "user",
          content:
            "（内部提示，请勿对用户复述、不要提任何工具名、不要道歉）" +
            "用户的档案信息还没有真正保存到库里。请先调用 calc_bmr_tdee 算出建议每日热量，" +
            "再调用 update_user_profile 把性别、年龄、身高、体重、活动量、目标连同 target_kcal" +
            "（以及用户提到的姓名/职业/禁忌/偏好）一起写库，落库成功后再自然地告诉用户每日目标、过渡到开始使用。",
        });
        continue; // 不收口，回去强制落库
      }
      yield { type: "today", data: getTodayLog(ctx.userId) };
      yield { type: "done" };
      return;
    }

    // 执行工具，回填 role:"tool" 结果
    for (const tc of calls) {
      const name = tc.function.name;
      let args: any = {};
      try {
        args = JSON.parse(tc.function.arguments || "{}");
      } catch {
        /* 容错：参数没拼完整就给空对象 */
      }
      console.log(`  🔧 ${name}(${tc.function.arguments})`);
      yield { type: "step", name };
      const out: any = await dispatch(name, args, ctx);
      console.log(`  👁  ${JSON.stringify(out)}`);
      // 记账供护栏判定。log_meal 现在只生成「待确认草稿卡」、不落库（真正写入在用户点确认后的 /api/meal/confirm）；
      // 但只要它被调用、卡片就出现了，这正是我们要的，所以调用即记账。护栏据此抓"谈记这餐却没出卡"。
      toolsCalledThisRun.push(name);
      // log_meal 把草稿推给前端，渲染成可编辑克数 + 待确认按钮的卡片
      if (name === "log_meal" && out?.pending) {
        yield { type: "meal", data: { meal_type: out.meal_type, items: out.items, total: out.total, pending: true } };
      }
      if (name === "recommend_meal") yield { type: "recommend", data: args };
      // 档案直接落库（不需二次确认），写完推最新档案让前端同步，否则档案页/建档完成态会停在旧状态
      if (name === "update_user_profile" && out?.ok) yield { type: "profile", data: getProfile(ctx.userId) };
      messages.push({ role: "tool", tool_call_id: tc.id, content: JSON.stringify(out) });
    }
  }

  // 兜底：超过最大轮次，不带 tools 强制收口
  const res: any = await client.chat.completions.create({
    model: MODEL,
    messages: [{ role: "system", content: SYSTEM }, ...messages],
    max_tokens: 1000,
  } as any);
  const txt = res.choices?.[0]?.message?.content ?? "";
  messages.push({ role: "assistant", content: txt });
  yield { type: "text", delta: txt };
  yield { type: "today", data: getTodayLog(ctx.userId) };
  yield { type: "done" };
}

/** 命令行/兼容用：消费 stream，返回最终文本。 */
export async function runAgent(messages: any[], ctx: AgentCtx): Promise<string> {
  let text = "";
  for await (const ev of runAgentStream(messages, ctx)) {
    if (ev.type === "text") text += ev.delta;
  }
  return text.trim();
}
