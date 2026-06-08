---
name: nutrition-calc
description: >-
  营养与热量的确定性计算。用 Mifflin-St Jeor 公式从身高/体重/年龄/性别/活动量/目标算出
  BMR(基础代谢)、TDEE(每日总消耗)和建议每日热量;并对多项食材做营养汇总(热量/蛋白/碳水/脂肪求和)。
  凡是要给用户建档算"每天该吃多少"、或把一餐拆出的多样食材加总成整餐营养时,都要用本 skill——
  这些数字必须由代码确定性算出,绝不能让模型自己估算或心算加总。
---

# nutrition-calc

营养与热量的确定性计算工具。核心原则:**识别归模型,量化归代码**。模型负责认出"吃了什么、多少克",
具体的数字一律交给这里的纯函数算,保证可复现、不出错。

实现位于 [scripts/calc.ts](scripts/calc.ts),导出两个纯函数。类型(`Sex`/`ActivityLevel`/`Goal`/`Nutrition`)
来自 `lib/agent/types`。

## 何时使用

- **建档 / 算每日热量目标**:用户报齐了身高、体重、年龄、性别、活动量、目标后,用 `bmrTdee` 算出建议每日热量。
- **整餐营养汇总**:把一餐拆成若干食材、各自查到营养后,用 `sumNutrition` 求和,得到整餐合计。
  禁止模型自己把各项相加。

## bmrTdee — 基础代谢与每日热量目标

Mifflin-St Jeor 公式。输入用户档案字段,返回三个数字。

**输入**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `weight_kg` | number | 体重(千克) |
| `height_cm` | number | 身高(厘米) |
| `age` | number | 年龄 |
| `sex` | `"male" \| "female"` | 性别 |
| `activity` | `sedentary \| light \| moderate \| active \| very_active` | 活动量 |
| `goal` | `lose \| maintain \| gain` | 减脂 / 保持 / 增肌 |

**算法**

- `BMR = 10·weight + 6.25·height − 5·age + (男 +5 / 女 −161)`
- `TDEE = BMR × 活动系数`(久坐 1.2 / 轻度 1.375 / 中度 1.55 / 较高 1.725 / 很高 1.9)
- `建议每日热量 = TDEE + 目标调整`,减脂 −500、增肌 +300、保持 0;并设 **1200 kcal 安全下限**(不低于此值)

**输出**:`{ bmr, tdee, daily_target }`,均为整数。

**示例**

```ts
import { bmrTdee } from "./scripts/calc";

bmrTdee({
  weight_kg: 80, height_cm: 175, age: 30,
  sex: "male", activity: "light", goal: "lose",
});
// → { bmr: 1699, tdee: 2336, daily_target: 1836 }
```

## sumNutrition — 整餐营养汇总

把多项食材的营养相加成一份合计。求和在代码里完成,杜绝模型自行加总出错。

**输入**:`Nutrition[]`,每项含 `{ kcal, protein_g, carb_g, fat_g }`(缺失字段按 0 处理)。

**输出**:`Nutrition`,热量四舍五入到整数,蛋白/碳水/脂肪保留 1 位小数。

**示例**

```ts
import { sumNutrition } from "./scripts/calc";

sumNutrition([
  { kcal: 130, protein_g: 2.7, carb_g: 28.2, fat_g: 0.3 }, // 米饭
  { kcal: 155, protein_g: 13.0, carb_g: 1.1, fat_g: 10.6 }, // 鸡蛋
]);
// → { kcal: 285, protein_g: 15.7, carb_g: 29.3, fat_g: 10.9 }
```
