import { getDietHistory, getTodayLog } from "@/lib/memory/store";

export const dynamic = "force-dynamic";

export async function GET() {
  const userId = "demo";
  // 获取过去 84 天的记录（12 周）
  const history = getDietHistory(userId, 84);
  const todayLog = getTodayLog(userId);

  const todayDate = new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD 本地时区

  // 组装今天的数据
  const todayEntry = {
    date: todayDate,
    kcal: todayLog.totals.kcal,
    target: todayLog.target,
    over_target: todayLog.totals.kcal > todayLog.target,
    meals: todayLog.meals.map((m) => ({ meal_type: m.meal_type, kcal: m.total.kcal })),
  };

  // 合并历史和今天的数据
  // 如果历史数据里已经包含今天，先过滤掉，避免重复
  const historyDays = (history.days || []).filter((d: any) => d.date !== todayDate);
  const combinedDays = [...historyDays, todayEntry];

  return Response.json({ days: combinedDays });
}
