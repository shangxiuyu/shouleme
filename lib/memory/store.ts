// Memory 层（本地 SQLite 实现）。函数签名与内存版一致，调用方无需改动。
import { getDb } from "../db/sqlite";
import type { MealItem, Profile } from "../agent/types";
import { sumNutrition } from "../skills/nutrition-calc/scripts/calc";

const today = () => new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD 本地
const nut = (r: any) => ({ kcal: r.total_kcal, protein_g: r.protein_g, carb_g: r.carb_g, fat_g: r.fat_g });

export function getProfile(userId: string): Profile | null {
  const r: any = getDb().prepare("SELECT * FROM profiles WHERE user_id=?").get(userId);
  if (!r) return null;
  return {
    user_id: r.user_id,
    name: r.name || "小苏",
    occupation: r.occupation || "产品经理",
    height_cm: r.height_cm,
    weight_kg: r.weight_kg,
    age: r.age,
    sex: r.sex,
    activity: r.activity,
    goal: r.goal,
    target_kcal: r.target_kcal,
    taboos: JSON.parse(r.taboos || "[]"),
    preferences: JSON.parse(r.preferences || "[]"),
  };
}

// 建档必填项：齐了才能算出每日热量目标，后续推荐/记录才有基准。
// 姓名、职业、禁忌、偏好都是可选项，不卡流程。
const REQUIRED_FIELDS: { key: keyof Profile; label: string }[] = [
  { key: "sex", label: "性别" },
  { key: "age", label: "年龄" },
  { key: "height_cm", label: "身高" },
  { key: "weight_kg", label: "体重" },
  { key: "activity", label: "活动量" },
  { key: "goal", label: "目标（减脂/保持/增肌）" },
];

/** 某项必填字段是否已有有效值（数字需 >0，枚举需非空）。 */
function hasField(p: Profile | null, key: keyof Profile): boolean {
  if (!p) return false;
  const v = p[key];
  if (v == null || v === "") return false;
  if (typeof v === "number") return v > 0;
  return true;
}

/** 返回还缺哪些必填字段的中文名（已建档完整则空数组）。 */
export function missingProfileFields(p: Profile | null): string[] {
  return REQUIRED_FIELDS.filter((f) => !hasField(p, f.key)).map((f) => f.label);
}

/** 档案必填项是否齐全。 */
export function isProfileComplete(p: Profile | null): boolean {
  return missingProfileFields(p).length === 0;
}

/** 清空用户档案，造出空白新用户以体验建档引导。只删 profiles 行，保留饮食/体重历史。 */
export function clearProfile(userId: string) {
  getDb().prepare("DELETE FROM profiles WHERE user_id=?").run(userId);
  return { ok: true };
}

export function updateProfile(userId: string, fields: Partial<Profile>) {
  const p = getProfile(userId); // 重置后可能为 null（行已删），此时走插入
  const n = { ...(p ?? ({} as Profile)), ...fields, user_id: userId };
  getDb()
    .prepare(
      `INSERT INTO profiles (user_id, name, occupation, height_cm, weight_kg, age, sex, activity, goal, target_kcal, taboos, preferences, updated_at)
       VALUES (@user_id, @name, @occupation, @height_cm, @weight_kg, @age, @sex, @activity, @goal, @target_kcal, @taboos, @preferences, @updated_at)
       ON CONFLICT(user_id) DO UPDATE SET
         name=excluded.name, occupation=excluded.occupation,
         height_cm=excluded.height_cm, weight_kg=excluded.weight_kg, age=excluded.age, sex=excluded.sex,
         activity=excluded.activity, goal=excluded.goal, target_kcal=excluded.target_kcal,
         taboos=excluded.taboos, preferences=excluded.preferences, updated_at=excluded.updated_at`
    )
    .run({
      user_id: userId,
      name: n.name || "小苏",
      occupation: n.occupation || "产品经理",
      height_cm: n.height_cm ?? null,
      weight_kg: n.weight_kg ?? null,
      age: n.age ?? null,
      sex: n.sex ?? null,
      activity: n.activity ?? null,
      goal: n.goal ?? null,
      target_kcal: n.target_kcal ?? null,
      taboos: JSON.stringify(n.taboos ?? []),
      preferences: JSON.stringify(n.preferences ?? []),
      updated_at: new Date().toISOString(),
    });
  // 体重有变更时，同步落一条当日体重历史（覆盖式：一天一条）
  if (fields.weight_kg != null && fields.weight_kg !== p?.weight_kg) {
    logWeight(userId, fields.weight_kg);
  }
  return { ok: true, profile: n };
}

/** 记录一次体重。day 默认今天；同一天重复记录则覆盖。同时把 profiles.weight_kg 更新为最新一条。 */
export function logWeight(userId: string, weight_kg: number, day?: string) {
  const d = day || today();
  getDb()
    .prepare(
      `INSERT INTO weight_logs (user_id,day,weight_kg,recorded_at) VALUES (?,?,?,?)
       ON CONFLICT(user_id,day) DO UPDATE SET weight_kg=excluded.weight_kg, recorded_at=excluded.recorded_at`
    )
    .run(userId, d, weight_kg, new Date().toISOString());
  // 若这是最新一天的记录，同步冗余到 profiles.weight_kg
  const latest: any = getDb()
    .prepare("SELECT day, weight_kg FROM weight_logs WHERE user_id=? ORDER BY day DESC LIMIT 1")
    .get(userId);
  if (latest) {
    getDb().prepare("UPDATE profiles SET weight_kg=? WHERE user_id=?").run(latest.weight_kg, userId);
  }
  return { ok: true, day: d, weight_kg };
}

/** 体重历史（按日期升序），默认近 90 天。 */
export function getWeightHistory(userId: string, days = 90) {
  const from = (() => {
    const d = new Date();
    d.setDate(d.getDate() - days);
    return d.toLocaleDateString("en-CA");
  })();
  const rows: any[] = getDb()
    .prepare("SELECT day, weight_kg FROM weight_logs WHERE user_id=? AND day>=? ORDER BY day")
    .all(userId, from);
  return { entries: rows.map((r) => ({ day: r.day, weight_kg: r.weight_kg })) };
}

export function getTodayLog(userId: string) {
  const p = getProfile(userId);
  const rows: any[] = getDb()
    .prepare("SELECT * FROM meals WHERE user_id=? AND day=? ORDER BY id")
    .all(userId, today());
  const totals = sumNutrition(rows.map(nut));
  const target = p?.target_kcal ?? 0;
  return {
    meals: rows.map((r) => ({
      meal_type: r.meal_type,
      total: nut(r),
      dishes: JSON.parse(r.dishes || "[]"),
      items: JSON.parse(r.items || "[]"),
      note: r.note ?? undefined,
      photo_url: r.photo_url ?? undefined,
    })),
    totals,
    target,
    remaining: target - totals.kcal,
  };
}

export function logMeal(
  userId: string,
  input: { meal_type: string; items: MealItem[]; dishes?: string[]; note?: string; photo_url?: string }
) {
  const total = sumNutrition(input.items);
  getDb()
    .prepare(
      `INSERT INTO meals (user_id,day,eaten_at,meal_type,note,photo_url,total_kcal,protein_g,carb_g,fat_g,items,dishes)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`
    )
    .run(
      userId, today(), new Date().toISOString(), input.meal_type, input.note ?? null, input.photo_url ?? null,
      total.kcal, total.protein_g, total.carb_g, total.fat_g, JSON.stringify(input.items), JSON.stringify(input.dishes ?? [])
    );
  const day = getTodayLog(userId);
  return { saved: true, meal_total: total, new_totals: day.totals, remaining: day.remaining };
}

export function getLastMeal(userId: string) {
  const r: any = getDb().prepare("SELECT * FROM meals WHERE user_id=? ORDER BY id DESC LIMIT 1").get(userId);
  if (!r) return null;
  return { meal_type: r.meal_type, dishes: JSON.parse(r.dishes || "[]"), items: JSON.parse(r.items || "[]"), total: nut(r) };
}

/** 过往 N 天（不含今天，今天用 get_today_log）的每日饮食汇总。 */
export function getDietHistory(userId: string, days = 7) {
  const from = (() => {
    const d = new Date();
    d.setDate(d.getDate() - days);
    return d.toLocaleDateString("en-CA");
  })();
  const rows: any[] = getDb()
    .prepare("SELECT * FROM meals WHERE user_id=? AND day>=? AND day<? ORDER BY day, id")
    .all(userId, from, today());
  const target = getProfile(userId)?.target_kcal ?? 0;

  const byDay = new Map<string, any[]>();
  for (const r of rows) {
    if (!byDay.has(r.day)) byDay.set(r.day, []);
    byDay.get(r.day)!.push(r);
  }
  const result = [...byDay.entries()].map(([date, rs]) => {
    const totals = sumNutrition(rs.map(nut));
    return {
      date,
      kcal: totals.kcal,
      target,
      over_target: totals.kcal > target,
      meals: rs.map((r) => ({ meal_type: r.meal_type, kcal: r.total_kcal })),
    };
  });
  return { days: result };
}

/** 预加载进 system 之外的「热上下文」快照 */
export function getSnapshot(userId: string): string {
  const p = getProfile(userId);
  const now = new Date().toLocaleString("zh-CN", { hour12: false });
  // 档案未建立：不输出脏数据（target=null 之类），改给明确标记，引导模型进建档流程
  const missing = missingProfileFields(p);
  if (missing.length) {
    return `[档案未建立] 还缺：${missing.join("、")} | 现在:${now}`;
  }
  const day = getTodayLog(userId);
  const consumed = day.meals.map((m) => `${m.meal_type}${m.total.kcal}`).join("+") || "无";
  return `目标:${p?.target_kcal}kcal/日 | 已摄入:${consumed}(共${day.totals.kcal}) | 剩余:${day.remaining} | 禁忌:${p?.taboos.join("、") || "无"} | 现在:${now}`;
}
