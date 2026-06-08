// 纯函数 Skill：营养/热量计算。所有数字都在这里确定性算出，不经 LLM。
import type { ActivityLevel, Goal, Nutrition, Sex } from "../../../agent/types";

const ACTIVITY: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  very_active: 1.9,
};

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Mifflin-St Jeor：基础代谢 + 每日总消耗 + 按目标给出的建议每日热量 */
export function bmrTdee(p: {
  weight_kg: number;
  height_cm: number;
  age: number;
  sex: Sex;
  activity: ActivityLevel;
  goal: Goal;
}) {
  const base = 10 * p.weight_kg + 6.25 * p.height_cm - 5 * p.age;
  const bmr = Math.round(base + (p.sex === "male" ? 5 : -161));
  const tdee = Math.round(bmr * (ACTIVITY[p.activity] ?? 1.2));
  const adjust = p.goal === "lose" ? -500 : p.goal === "gain" ? 300 : 0;
  const daily_target = Math.max(1200, tdee + adjust); // 不低于 1200 的安全下限
  return { bmr, tdee, daily_target };
}

/** 多样食物的营养汇总（服务端求和，杜绝 LLM 自己加总） */
export function sumNutrition(items: Nutrition[]): Nutrition {
  const acc = items.reduce(
    (a, x) => ({
      kcal: a.kcal + (x.kcal || 0),
      protein_g: a.protein_g + (x.protein_g || 0),
      carb_g: a.carb_g + (x.carb_g || 0),
      fat_g: a.fat_g + (x.fat_g || 0),
    }),
    { kcal: 0, protein_g: 0, carb_g: 0, fat_g: 0 }
  );
  return {
    kcal: Math.round(acc.kcal),
    protein_g: round1(acc.protein_g),
    carb_g: round1(acc.carb_g),
    fat_g: round1(acc.fat_g),
  };
}
