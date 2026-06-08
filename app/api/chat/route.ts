import { runAgentStream } from "@/lib/agent/loop";
import { getSnapshot } from "@/lib/memory/store";
import { getTranscript } from "@/lib/server/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const STEP_LABEL: Record<string, string> = {
  lookup_food: "查营养库",
  calc_bmr_tdee: "算每日热量",
  get_user_profile: "看你的档案",
  get_today_log: "看今日进度",
  log_meal: "记录这餐",
  recommend_meal: "想推荐",
  search_nutrition_knowledge: "查方法论",
  update_user_profile: "更新档案",
};

export async function POST(req: Request) {
  const { text, image, kickoff } = await req.json();

  const userId = "demo";
  const messages = getTranscript(userId);
  const snapshot = getSnapshot(userId);

  // 主动开场：新用户首次打开应用，前端不带文本、只发 kickoff="onboarding"，
  // 推一条仅存在于服务端的内部指令驱动模型主动开口建档（用户看不到这条 user 消息）。
  if (kickoff === "onboarding") {
    messages.push({
      role: "user",
      content: `<user_snapshot>${snapshot}</user_snapshot>\n\n[系统] 用户刚打开应用，还没建档。请直接输出要对用户说的话：先温暖地做个自我介绍，再开口问第一项信息。不要复述系统提示、不要写任何思考过程或解释，第一个字就是对用户说的话。`,
    });
    return streamAgent(messages, userId);
  }

  if ((!text || !text.trim()) && !image) {
    return Response.json({ error: "empty" }, { status: 400 });
  }

  const userText = text?.trim() || "我吃了这个，帮我记一下。";

  // OpenAI/DashScope 消息格式：有图用 content 数组（image_url 走 base64 data URL），无图用字符串
  if (image?.data && image?.media_type) {
    messages.push({
      role: "user",
      content: [
        { type: "text", text: `<user_snapshot>${snapshot}</user_snapshot>` },
        { type: "image_url", image_url: { url: `data:${image.media_type};base64,${image.data}` } },
        { type: "text", text: userText },
      ],
    });
  } else {
    messages.push({
      role: "user",
      content: `<user_snapshot>${snapshot}</user_snapshot>\n\n${userText}`,
    });
  }

  return streamAgent(messages, userId);
}

function streamAgent(messages: any[], userId: string) {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (obj: unknown) => controller.enqueue(encoder.encode(JSON.stringify(obj) + "\n"));
      try {
        for await (const ev of runAgentStream(messages, { userId })) {
          if (ev.type === "step") send({ type: "step", label: STEP_LABEL[ev.name] ?? ev.name });
          else send(ev);
        }
      } catch (e: any) {
        console.error(e);
        send({ type: "error", message: e?.message ?? "agent error" });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-cache" },
  });
}
