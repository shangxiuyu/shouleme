// 工具（Action）定义 + 分发。OpenAI / DashScope 的 function 格式。识别归模型，量化归工具。
import { lookupFood } from "../data/foods";
import * as store from "../memory/store";
import { searchKnowledge } from "../rag/search";
import { bmrTdee, sumNutrition } from "../skills/nutrition-calc/scripts/calc";
import type { AgentCtx } from "./types";

const fn = (name: string, description: string, parameters: any) => ({
  type: "function",
  function: { name, description, parameters },
});

export const TOOLS = [
  fn(
    "lookup_food",
    "查询食物的营养数据（每100克的热量/蛋白/碳水/脂肪）。给出 grams 时同时返回该份量的营养。所有数字只能来自这个工具，不要自己编。",
    {
      type: "object",
      properties: {
        query: { type: "string", description: "食物名，如 红烧肉、米饭、鸡蛋" },
        grams: { type: "number", description: "该食物的克数（可选，用于算这一份的营养）" },
      },
      required: ["query"],
    }
  ),
  fn(
    "calc_bmr_tdee",
    "根据身高体重年龄性别活动量与目标，计算基础代谢、每日总消耗和建议每日热量。建档或用户问『我每天该吃多少』时用。",
    {
      type: "object",
      properties: {
        weight_kg: { type: "number" },
        height_cm: { type: "number" },
        age: { type: "number" },
        sex: { type: "string", enum: ["male", "female"] },
        activity: { type: "string", enum: ["sedentary", "light", "moderate", "active", "very_active"] },
        goal: { type: "string", enum: ["lose", "maintain", "gain"] },
      },
      required: ["weight_kg", "height_cm", "age", "sex", "activity", "goal"],
    }
  ),
  fn("get_user_profile", "获取用户档案（身高体重、目标、活动量、禁忌、偏好）。", {
    type: "object",
    properties: {},
  }),
  fn("get_today_log", "获取今日已记录的餐、累计营养、目标与剩余热量额度。", {
    type: "object",
    properties: {},
  }),
  fn(
    "get_diet_history",
    "查询用户过往几天的饮食数据（每天总热量、是否超标、吃了哪几餐）。晚间复盘、发现规律、停滞期分析时用，别凭空说。",
    {
      type: "object",
      properties: { days: { type: "number", description: "往前看几天，默认 7" } },
    }
  ),
  fn(
    "log_meal",
    "把一餐拆好后生成一张【待确认草稿卡】。dishes 填这一餐有哪几道【成品菜】（如 黄焖鸡米饭、凉拌黄瓜），items 里每样食物含名称/克数/各自营养（即把菜拆成的食材，先用 lookup_food 取数）。注意：这一步【不会落库】，只是把拆解结果摆给用户在卡片上微调克数、再点「确认入库」才真正记录。所以调用后请用『确认下数量对不对』的语气，不要声称已记录。",
    {
      type: "object",
      properties: {
        meal_type: { type: "string", enum: ["breakfast", "lunch", "dinner", "snack"] },
        dishes: {
          type: "array",
          items: { type: "string" },
          description: "这一餐的成品菜名列表，用户视角看到的菜，如 [\"黄焖鸡米饭\",\"凉拌黄瓜\"]。区别于 items（拆出来用于算热量的食材）。",
        },
        items: {
          type: "array",
          items: {
            type: "object",
            properties: {
              name: { type: "string" },
              grams: { type: "number" },
              kcal: { type: "number" },
              protein_g: { type: "number" },
              carb_g: { type: "number" },
              fat_g: { type: "number" },
            },
            required: ["name", "grams", "kcal", "protein_g", "carb_g", "fat_g"],
          },
        },
        note: { type: "string" },
        photo_url: { type: "string" },
      },
      required: ["meal_type", "items"],
    }
  ),
  fn(
    "recommend_meal",
    "给出餐前推荐时调用，输出结构化推荐（前端会渲染成推荐卡）。给推荐时务必用它，之后可再补一句口语化的话。",
    {
      type: "object",
      properties: {
        dish: { type: "string", description: "推荐的具体菜品/组合，如 番茄龙利鱼 + 杂粮饭" },
        kcal_estimate: { type: "number", description: "这份推荐的预估总热量" },
        tags: { type: "array", items: { type: "string" }, description: "标签，如 已避开香菜、高蛋白、低脂" },
        reason: { type: "string", description: "一句话理由" },
      },
      required: ["dish", "kcal_estimate", "reason"],
    }
  ),
  fn(
    "search_nutrition_knowledge",
    "检索减脂方法论知识（外卖怎么选、停滞期处理、运动营养等）。需要据可查的策略性建议时用。",
    {
      type: "object",
      properties: { query: { type: "string" } },
      required: ["query"],
    }
  ),
  fn(
    "update_user_profile",
    "更新用户档案。可改任意字段：用户提到改名/换工作/体重变化/调整目标或活动量/新增或去掉禁忌或偏好时调用。只传需要改的字段即可（部分更新）。",
    {
      type: "object",
      properties: {
        name: { type: "string", description: "姓名" },
        occupation: { type: "string", description: "职业" },
        sex: { type: "string", enum: ["male", "female"] },
        age: { type: "number" },
        height_cm: { type: "number" },
        weight_kg: { type: "number", description: "体重(kg)。会自动记入当日体重历史；只想记录体重也可直接用 log_weight。" },
        goal: { type: "string", enum: ["lose", "maintain", "gain"], description: "减脂/保持/增肌" },
        activity: { type: "string", enum: ["sedentary", "light", "moderate", "active", "very_active"] },
        target_kcal: { type: "number", description: "每日目标热量" },
        taboos: { type: "array", items: { type: "string" }, description: "饮食禁忌，传完整列表（覆盖式更新）" },
        preferences: { type: "array", items: { type: "string" }, description: "口味偏好，传完整列表（覆盖式更新）" },
      },
    }
  ),
  fn(
    "log_weight",
    "记录用户某天的体重（kg）。用户报体重时调用。同一天重复记录会覆盖。不传 day 则记今天。",
    {
      type: "object",
      properties: {
        weight_kg: { type: "number" },
        day: { type: "string", description: "日期 YYYY-MM-DD，可选，默认今天" },
      },
      required: ["weight_kg"],
    }
  ),
  fn(
    "get_weight_history",
    "查询用户体重变化历史（按日期）。复盘减脂进展、判断是否进入停滞期、用户问『我瘦了多少』时用，别凭空说。",
    {
      type: "object",
      properties: { days: { type: "number", description: "往前看几天，默认 90" } },
    }
  ),
];

export async function dispatch(name: string, input: any, ctx: AgentCtx) {
  // 硬门禁：档案未建立时，禁止记餐/推荐这类依赖热量基准的动作，防止模型绕过 prompt。
  // 错误写成「给模型的内部指令」而非「操作失败」，避免模型对着它向用户道歉、提"没法记餐"。
  if ((name === "log_meal" || name === "recommend_meal") && !store.isProfileComplete(store.getProfile(ctx.userId))) {
    const missing = store.missingProfileFields(store.getProfile(ctx.userId));
    return {
      error: "ONBOARDING_IN_PROGRESS",
      instruction: `当前正在建档引导中，请【忽略这次工具调用】，不要向用户道歉、也不要提"记餐/推荐/没法记"之类的话。直接继续自然地把建档问完即可。还缺：${missing.join("、")}`,
    };
  }
  switch (name) {
    case "lookup_food":
      return lookupFood(input.query, input.grams); // 本地结构化精确匹配，数字只来自这里
    case "calc_bmr_tdee":
      return bmrTdee(input);
    case "get_user_profile":
      return store.getProfile(ctx.userId) ?? { error: "no profile" };
    case "get_today_log":
      return store.getTodayLog(ctx.userId);
    case "get_diet_history":
      return store.getDietHistory(ctx.userId, input.days ?? 7);
    case "log_meal": {
      // 不落库：只算总数，返回一张待用户确认的草稿。真正写库在用户点「确认入库」后（见 /api/meal/confirm）。
      const total = sumNutrition(input.items ?? []);
      return {
        pending: true,
        meal_type: input.meal_type,
        dishes: input.dishes ?? [],
        items: input.items ?? [],
        note: input.note,
        photo_url: input.photo_url,
        total,
      };
    }
    case "recommend_meal":
      return { ok: true }; // 仅作结构化输出锚点，前端从 tool_call 拿 input 渲染推荐卡
    case "search_nutrition_knowledge":
      return { results: await searchKnowledge(input.query) };
    case "update_user_profile":
      return store.updateProfile(ctx.userId, input);
    case "log_weight":
      return store.logWeight(ctx.userId, input.weight_kg, input.day);
    case "get_weight_history":
      return store.getWeightHistory(ctx.userId, input.days ?? 90);
    default:
      return { error: `unknown tool ${name}` };
  }
}
