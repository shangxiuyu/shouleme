"use client";
import { useState } from "react";

type Item = {
  name: string;
  grams: number;
  kcal: number;
  protein_g?: number;
  carb_g?: number;
  fat_g?: number;
};
type Total = { kcal: number; protein_g?: number; carb_g?: number; fat_g?: number };
type Meal = { meal_type: string; dishes?: string[]; items: Item[]; total: Total; pending?: boolean };

// 记餐确认条：AI 用文字讲清拆解明细，这里只提供「确认入库 / 取消」两个动作。
// 点确认才真正落库（POST /api/meal/confirm）。明细与可编辑份量已交给文字，不在此重复展示。
export default function MealConfirm({
  meal,
  onConfirmed,
  onCancel,
}: {
  meal: Meal;
  onConfirmed?: (today: any) => void;
  onCancel?: () => void;
}) {
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "cancelled">("idle");

  async function confirm() {
    setStatus("saving");
    try {
      const res = await fetch("/api/meal/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ meal_type: meal.meal_type, items: meal.items, dishes: meal.dishes, note: (meal as any).note }),
      });
      const data = await res.json();
      if (data?.ok) {
        setStatus("saved");
        if (data.today) onConfirmed?.(data.today);
      } else {
        setStatus("idle");
      }
    } catch {
      setStatus("idle");
    }
  }

  if (status === "saved") {
    return <div className="confirm-bar done">✓ 已记上今日，合计约 {meal.total.kcal} 卡</div>;
  }
  if (status === "cancelled") {
    return <div className="confirm-bar cancelled">已取消，这餐没记</div>;
  }

  return (
    <div className="confirm-bar">
      <button className="confirm-btn primary" disabled={status === "saving"} onClick={confirm}>
        {status === "saving" ? "记录中…" : "确认"}
      </button>
    </div>
  );
}
