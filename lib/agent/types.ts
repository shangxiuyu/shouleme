export type Sex = "male" | "female";
export type ActivityLevel =
  | "sedentary"
  | "light"
  | "moderate"
  | "active"
  | "very_active";
export type Goal = "lose" | "maintain" | "gain";

export interface Nutrition {
  kcal: number;
  protein_g: number;
  carb_g: number;
  fat_g: number;
}

export interface Profile {
  user_id: string;
  name?: string;
  occupation?: string;
  height_cm: number;
  weight_kg: number;
  age: number;
  sex: Sex;
  activity: ActivityLevel;
  goal: Goal;
  target_kcal: number;
  taboos: string[];
  preferences: string[];
}

export interface MealItem extends Nutrition {
  name: string;
  grams: number;
  source?: string;
}

export interface Meal {
  id: string;
  meal_type: string;
  eaten_at: string;
  note?: string;
  photo_url?: string;
  items: MealItem[];
  total: Nutrition;
}

export interface FoodRow {
  name: string;
  aliases: string[];
  category: string;
  kcal_100g: number;
  protein_100g: number;
  carb_100g: number;
  fat_100g: number;
}

/** 工具执行所需的上下文（当前是哪个用户等） */
export interface AgentCtx {
  userId: string;
}
