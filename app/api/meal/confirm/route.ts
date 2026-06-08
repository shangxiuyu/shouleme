// 用户在草稿卡上点「确认入库」后，才真正把这一餐写进数据库。
// AI 调 log_meal 只生成草稿（见 lib/agent/tools.ts），落库这一步发生在这里。
import { logMeal, getTodayLog } from "@/lib/memory/store";
import { getTranscript } from "@/lib/server/session";
import type { MealItem } from "@/lib/agent/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MEAL_TYPES = ["breakfast", "lunch", "dinner", "snack"];

export async function POST(req: Request) {
  const userId = "demo";
  try {
    const body = await req.json();
    const meal_type: string = body?.meal_type;
    const items: MealItem[] = Array.isArray(body?.items) ? body.items : [];
    const dishes: string[] = Array.isArray(body?.dishes) ? body.dishes : [];

    if (!MEAL_TYPES.includes(meal_type)) {
      return Response.json({ error: "invalid meal_type" }, { status: 400 });
    }
    if (items.length === 0) {
      return Response.json({ error: "empty items" }, { status: 400 });
    }

    const result = logMeal(userId, {
      meal_type,
      items,
      dishes,
      note: body?.note,
      photo_url: body?.photo_url,
    });

    // 往对话原文补一条系统备注，让 AI 后续对话视角与已落库的事实一致，不会重复让用户确认同一餐。
    const transcript = getTranscript(userId);
    transcript.push({
      role: "system",
      content:
        `[系统记录] 用户已确认入库：${meal_type}，本餐合计 ${result.meal_total.kcal}kcal。` +
        `当日累计 ${result.new_totals.kcal}kcal，剩余额度 ${result.remaining}kcal。后续可据此反馈，不要再让用户确认这一餐。`,
    });

    return Response.json({ ok: true, today: getTodayLog(userId), ...result });
  } catch (err: any) {
    return Response.json({ error: err?.message ?? "confirm failed" }, { status: 400 });
  }
}
