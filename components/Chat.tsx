"use client";
import { useEffect, useRef, useState } from "react";
import { marked } from "marked";
import Composer, { type OutImage } from "./Composer";
import MealConfirm from "./MealCard";
import ProgressRing from "./ProgressRing";
import RecommendCard from "./RecommendCard";
import type { Profile } from "@/lib/agent/types";

function renderMarkdown(text: string) {
  try {
    return { __html: marked.parse(text, { async: false }) as string };
  } catch {
    return { __html: text };
  }
}

type Meal = { meal_type: string; dishes?: string[]; items: any[]; total: { kcal: number }; pending?: boolean };
type Recommend = { dish: string; kcal_estimate?: number; tags?: string[]; reason?: string };
type Today = {
  meals: {
    meal_type: string;
    total: { kcal: number };
    dishes?: string[];
    items?: { name: string; grams: number; kcal: number }[];
    note?: string;
    photo_url?: string;
  }[];
  totals: {
    kcal: number;
    protein_g?: number;
    carb_g?: number;
    fat_g?: number;
  };
  target: number;
  remaining: number;
};
type Msg = {
  role: "user" | "agent";
  text?: string;
  photo?: string;
  meal?: Meal | null;
  recommend?: Recommend | null;
  steps?: string[];
};

function ReportView({
  todayTarget,
  combinedDays,
  columns,
  daysMap,
}: {
  todayTarget: number;
  combinedDays: any[];
  columns: string[][];
  daysMap: Map<string, any>;
}) {
  const loggedDays = combinedDays.filter((d) => d.kcal > 0);
  const avgKcal = loggedDays.length > 0
    ? Math.round(loggedDays.reduce((acc, d) => acc + d.kcal, 0) / loggedDays.length)
    : 0;

  const compliantDays = loggedDays.filter((d) => d.kcal <= (d.target || todayTarget)).length;
  const complianceRate = loggedDays.length > 0
    ? Math.round((compliantDays / loggedDays.length) * 100)
    : 0;

  // Streak calculation
  let streak = 0;
  const todayStr = new Date().toLocaleDateString("en-CA");
  const yesterdayStr = new Date(Date.now() - 86400000).toLocaleDateString("en-CA");
  const loggedDates = new Set(loggedDays.map((d) => d.date));

  if (loggedDates.has(todayStr) || loggedDates.has(yesterdayStr)) {
    const checkDate = loggedDates.has(todayStr) ? new Date() : new Date(Date.now() - 86400000);
    while (true) {
      const dateStr = checkDate.toLocaleDateString("en-CA");
      if (loggedDates.has(dateStr)) {
        streak++;
        checkDate.setDate(checkDate.getDate() - 1);
      } else {
        break;
      }
    }
  }

  return (
    <div className="report-content">
      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-title">平均日摄入</div>
          <div className="stat-value">{avgKcal} <span className="unit">kcal</span></div>
          <div className="stat-desc">记录日均值</div>
        </div>
        <div className="stat-card">
          <div className="stat-title">热量达标率</div>
          <div className="stat-value">{complianceRate}%</div>
          <div className="stat-desc">未超目标天数占比</div>
        </div>
        <div className="stat-card">
          <div className="stat-title">持续记录</div>
          <div className="stat-value">{streak} <span className="unit">天</span></div>
          <div className="stat-desc">连续打卡记录天数</div>
        </div>
      </div>

      <div className="heatmap-container">
        <h4 className="section-title">热量打卡日历</h4>
        <p className="section-subtitle">展示过去 12 周的卡路里控制情况</p>

        <div className="heatmap-wrapper">
          <div className="heatmap-row-labels">
            <span>一</span>
            <span>三</span>
            <span>五</span>
            <span>日</span>
          </div>

          <div className="heatmap-grid">
            {columns.map((weekDates, colIdx) => (
              <div className="heatmap-column" key={colIdx}>
                {weekDates.map((dateStr) => {
                  const log = daysMap.get(dateStr);
                  let levelClass = "level-0";
                  let tooltipText = `${dateStr}: 未记录饮食`;

                  if (log && log.kcal > 0) {
                    const target = log.target || todayTarget || 1500;
                    const ratio = log.kcal / target;

                    if (log.kcal > target) {
                      levelClass = "level-over";
                      tooltipText = `${dateStr}: 已摄入 ${log.kcal} kcal (超标 ${log.kcal - target} kcal)`;
                    } else {
                      if (ratio < 0.4) levelClass = "level-1";
                      else if (ratio < 0.75) levelClass = "level-2";
                      else levelClass = "level-3";
                      tooltipText = `${dateStr}: 已摄入 ${log.kcal} / 目标 ${target} kcal (达标)`;
                    }
                  }

                  return (
                    <div
                      className={`heatmap-cell ${levelClass}`}
                      key={dateStr}
                      title={tooltipText}
                    />
                  );
                })}
              </div>
            ))}
          </div>
        </div>

        <div className="heatmap-legend">
          <span>少/未记</span>
          <div className="legend-cells">
            <div className="heatmap-cell level-0" />
            <div className="heatmap-cell level-1" />
            <div className="heatmap-cell level-2" />
            <div className="heatmap-cell level-3" />
            <div className="heatmap-cell level-over" />
          </div>
          <span>多/超标</span>
        </div>
      </div>

      <div className="report-analysis">
        <div className="analysis-icon">🌿</div>
        <div className="analysis-text">
          <h5>智能减脂建议</h5>
          <p>
            {complianceRate >= 70
              ? "您的饮食控制表现极佳！过去一段时间的大部分天数热量都维持在合理区间，请继续保持这套节奏，适当补充蛋白质以维持肌肉量。"
              : complianceRate >= 40
              ? "饮食习惯良好，但偶尔会有超标情况。建议在周末或聚餐前做好热量规划，多用外卖/自炊低热量替代方案，减脂成效会更稳健。"
              : "饮食控制还有提升空间。多尝试使用『瘦了么』记录日常餐食，多听取 AI 的餐前低卡推荐，从小习惯改起，我们陪你一起坚持！"}
          </p>
        </div>
      </div>
    </div>
  );
}

type WeightEntry = { day: string; weight_kg: number };

function WeightTrend({ entries }: { entries: WeightEntry[] }) {
  if (entries.length === 0) {
    return <div className="profile-empty-hint">还没有体重记录，去编辑资料里更新体重吧～</div>;
  }
  if (entries.length === 1) {
    return (
      <div className="weight-single">
        <span className="weight-single-val">{entries[0].weight_kg}</span>
        <span className="weight-single-unit">kg</span>
        <span className="weight-single-date">{entries[0].day}</span>
      </div>
    );
  }

  const W = 300;
  const H = 96;
  const padX = 10;
  const padY = 14;
  const weights = entries.map((e) => e.weight_kg);
  const min = Math.min(...weights);
  const max = Math.max(...weights);
  const span = max - min || 1;
  const n = entries.length;

  const pts = entries.map((e, i) => {
    const x = padX + (i / (n - 1)) * (W - padX * 2);
    const y = padY + (1 - (e.weight_kg - min) / span) * (H - padY * 2);
    return { x, y, ...e };
  });

  const linePath = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  const areaPath = `${linePath} L${pts[n - 1].x.toFixed(1)},${H - padY} L${pts[0].x.toFixed(1)},${H - padY} Z`;

  const last = weights[n - 1];
  const delta = Math.round((last - weights[0]) * 10) / 10;

  return (
    <div className="weight-trend">
      <div className="weight-trend-head">
        <div>
          <span className="weight-cur">{last}</span>
          <span className="weight-cur-unit">kg</span>
        </div>
        <div className={`weight-delta ${delta < 0 ? "down" : delta > 0 ? "up" : ""}`}>
          {delta < 0 ? "↓" : delta > 0 ? "↑" : ""}
          {Math.abs(delta)} kg
          <span className="weight-delta-sub">较 {entries[0].day.slice(5)}</span>
        </div>
      </div>
      <svg className="weight-svg" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
        <defs>
          <linearGradient id="wgrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="rgba(142,118,195,0.28)" />
            <stop offset="100%" stopColor="rgba(142,118,195,0)" />
          </linearGradient>
        </defs>
        <path d={areaPath} fill="url(#wgrad)" />
        <path d={linePath} fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        {pts.map((p, i) => (
          <circle key={i} cx={p.x} cy={p.y} r={i === n - 1 ? 3.5 : 2} fill={i === n - 1 ? "var(--accent)" : "#fff"} stroke="var(--accent)" strokeWidth="1.5">
            <title>{`${p.day}: ${p.weight_kg} kg`}</title>
          </circle>
        ))}
      </svg>
      <div className="weight-trend-foot">
        <span>{entries[0].day.slice(5)}</span>
        <span>{entries[n - 1].day.slice(5)}</span>
      </div>
    </div>
  );
}

const SEX_LABEL: Record<string, string> = { male: "男", female: "女" };
const ACTIVITY_LABEL: Record<string, string> = {
  sedentary: "久坐少动",
  light: "轻度活动",
  moderate: "中度活动",
  active: "活跃",
  very_active: "高强度活动",
};
const GOAL_LABEL: Record<string, string> = {
  lose: "减脂",
  maintain: "保持",
  gain: "增肌",
};

function ProfileView({
  profile,
  onSaved,
}: {
  profile: Profile | null;
  onSaved: (p: Profile) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState<Profile | null>(profile);
  const [tabooInput, setTabooInput] = useState("");
  const [prefInput, setPrefInput] = useState("");
  const [weights, setWeights] = useState<WeightEntry[]>([]);

  useEffect(() => {
    setDraft(profile);
  }, [profile]);

  const loadWeights = () => {
    fetch("/api/weight")
      .then((res) => res.json())
      .then((data) => {
        if (data?.entries) setWeights(data.entries);
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadWeights();
  }, []);

  function startEdit() {
    setDraft(profile);
    setTabooInput("");
    setPrefInput("");
    setEditing(true);
  }

  function cancelEdit() {
    setDraft(profile);
    setEditing(false);
  }

  function setField<K extends keyof Profile>(key: K, value: Profile[K]) {
    setDraft((d) => (d ? { ...d, [key]: value } : d));
  }

  function addTag(field: "taboos" | "preferences", value: string) {
    const v = value.trim();
    if (!v) return;
    setDraft((d) => {
      if (!d) return d;
      const list = d[field] || [];
      if (list.includes(v)) return d;
      return { ...d, [field]: [...list, v] };
    });
  }

  function removeTag(field: "taboos" | "preferences", idx: number) {
    setDraft((d) => {
      if (!d) return d;
      const list = [...(d[field] || [])];
      list.splice(idx, 1);
      return { ...d, [field]: list };
    });
  }

  async function save() {
    if (!draft) return;
    setSaving(true);
    try {
      const res = await fetch("/api/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: draft.name,
          occupation: draft.occupation,
          sex: draft.sex,
          age: draft.age,
          height_cm: draft.height_cm,
          weight_kg: draft.weight_kg,
          goal: draft.goal,
          activity: draft.activity,
          target_kcal: draft.target_kcal,
          taboos: draft.taboos,
          preferences: draft.preferences,
        }),
      });
      const data = await res.json();
      if (data?.ok && data.profile) {
        onSaved(data.profile);
        loadWeights();
        setEditing(false);
      }
    } catch {
      // 保存失败，保留编辑态
    } finally {
      setSaving(false);
    }
  }

  let bmi: number | null = null;
  let bmiLabel = "";
  if (profile?.height_cm && profile?.weight_kg) {
    const h = profile.height_cm / 100;
    bmi = Math.round((profile.weight_kg / (h * h)) * 10) / 10;
    bmiLabel = bmi < 18.5 ? "偏瘦" : bmi < 24 ? "正常" : bmi < 28 ? "偏胖" : "肥胖";
  }

  if (!profile || !draft) {
    return (
      <div className="report-content">
        <div className="profile-empty">还没有档案信息，先和「瘦了么」聊聊你的情况吧～</div>
      </div>
    );
  }

  if (editing) {
    return (
      <div className="report-content">
        <div className="profile-section">
          <h4 className="section-title">基本信息</h4>
          <div className="profile-edit-rows">
            <label className="profile-edit-row">
              <span className="profile-row-key">姓名</span>
              <input className="profile-input" value={draft.name || ""} onChange={(e) => setField("name", e.target.value)} placeholder="未填写" />
            </label>
            <label className="profile-edit-row">
              <span className="profile-row-key">性别</span>
              <select className="profile-input" value={draft.sex || ""} onChange={(e) => setField("sex", e.target.value as Profile["sex"])}>
                <option value="male">男</option>
                <option value="female">女</option>
              </select>
            </label>
            <label className="profile-edit-row">
              <span className="profile-row-key">年龄</span>
              <input className="profile-input" type="number" value={draft.age ?? ""} onChange={(e) => setField("age", Number(e.target.value))} placeholder="岁" />
            </label>
            <label className="profile-edit-row">
              <span className="profile-row-key">职业</span>
              <input className="profile-input" value={draft.occupation || ""} onChange={(e) => setField("occupation", e.target.value)} placeholder="未填写" />
            </label>
            <label className="profile-edit-row">
              <span className="profile-row-key">身高</span>
              <input className="profile-input" type="number" value={draft.height_cm ?? ""} onChange={(e) => setField("height_cm", Number(e.target.value))} placeholder="cm" />
            </label>
            <label className="profile-edit-row">
              <span className="profile-row-key">体重</span>
              <input className="profile-input" type="number" value={draft.weight_kg ?? ""} onChange={(e) => setField("weight_kg", Number(e.target.value))} placeholder="kg" />
            </label>
          </div>
        </div>

        <div className="profile-section">
          <h4 className="section-title">健康目标</h4>
          <div className="profile-edit-rows">
            <label className="profile-edit-row">
              <span className="profile-row-key">目标</span>
              <select className="profile-input" value={draft.goal || ""} onChange={(e) => setField("goal", e.target.value as Profile["goal"])}>
                <option value="lose">减脂</option>
                <option value="maintain">保持</option>
                <option value="gain">增肌</option>
              </select>
            </label>
            <label className="profile-edit-row">
              <span className="profile-row-key">活动量</span>
              <select className="profile-input" value={draft.activity || ""} onChange={(e) => setField("activity", e.target.value as Profile["activity"])}>
                <option value="sedentary">久坐少动</option>
                <option value="light">轻度活动</option>
                <option value="moderate">中度活动</option>
                <option value="active">活跃</option>
                <option value="very_active">高强度活动</option>
              </select>
            </label>
            <label className="profile-edit-row">
              <span className="profile-row-key">每日目标热量</span>
              <input className="profile-input" type="number" value={draft.target_kcal ?? ""} onChange={(e) => setField("target_kcal", Number(e.target.value))} placeholder="kcal" />
            </label>
          </div>
        </div>

        <div className="profile-section">
          <h4 className="section-title">饮食禁忌</h4>
          <div className="profile-tags">
            {(draft.taboos || []).map((t, i) => (
              <span className="profile-tag taboo editable" key={i}>
                {t}
                <button className="tag-remove" onClick={() => removeTag("taboos", i)}>×</button>
              </span>
            ))}
          </div>
          <div className="tag-add-row">
            <input
              className="profile-input"
              value={tabooInput}
              onChange={(e) => setTabooInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addTag("taboos", tabooInput); setTabooInput(""); } }}
              placeholder="输入后回车添加，如：海鲜"
            />
            <button className="tag-add-btn" onClick={() => { addTag("taboos", tabooInput); setTabooInput(""); }}>添加</button>
          </div>
        </div>

        <div className="profile-section">
          <h4 className="section-title">口味偏好</h4>
          <div className="profile-tags">
            {(draft.preferences || []).map((t, i) => (
              <span className="profile-tag pref editable" key={i}>
                {t}
                <button className="tag-remove" onClick={() => removeTag("preferences", i)}>×</button>
              </span>
            ))}
          </div>
          <div className="tag-add-row">
            <input
              className="profile-input"
              value={prefInput}
              onChange={(e) => setPrefInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addTag("preferences", prefInput); setPrefInput(""); } }}
              placeholder="输入后回车添加，如：清淡"
            />
            <button className="tag-add-btn" onClick={() => { addTag("preferences", prefInput); setPrefInput(""); }}>添加</button>
          </div>
        </div>

        <div className="profile-actions">
          <button className="profile-btn ghost" onClick={cancelEdit} disabled={saving}>取消</button>
          <button className="profile-btn primary" onClick={save} disabled={saving}>{saving ? "保存中…" : "保存"}</button>
        </div>
      </div>
    );
  }

  return (
    <div className="report-content">
      <div className="profile-hero">
        <div className="profile-hero-avatar">
          <img src="/avatars/tomato.png" alt="头像" />
        </div>
        <div className="profile-hero-name">{profile.name || "小苏"}</div>
        <div className="profile-hero-sub">
          {profile.occupation || "未填写职业"}
          {profile.sex ? ` · ${SEX_LABEL[profile.sex] || ""}` : ""}
          {profile.age ? ` · ${profile.age} 岁` : ""}
        </div>
        <button className="profile-edit-btn" onClick={startEdit}>编辑资料</button>
      </div>

      <div className="profile-metrics">
        <div className="profile-metric">
          <div className="profile-metric-value">{profile.height_cm || "--"}<span className="unit">cm</span></div>
          <div className="profile-metric-title">身高</div>
        </div>
        <div className="profile-metric">
          <div className="profile-metric-value">{profile.weight_kg || "--"}<span className="unit">kg</span></div>
          <div className="profile-metric-title">体重</div>
        </div>
        <div className="profile-metric">
          <div className="profile-metric-value">{bmi ?? "--"}</div>
          <div className="profile-metric-title">BMI{bmiLabel ? ` · ${bmiLabel}` : ""}</div>
        </div>
      </div>

      <div className="profile-section">
        <h4 className="section-title">体重趋势</h4>
        <WeightTrend entries={weights} />
      </div>

      <div className="profile-section">
        <h4 className="section-title">基本信息</h4>
        <div className="profile-rows">
          <div className="profile-row"><span className="profile-row-key">姓名</span><span className="profile-row-val">{profile.name || "未填写"}</span></div>
          <div className="profile-row"><span className="profile-row-key">性别</span><span className="profile-row-val">{profile.sex ? SEX_LABEL[profile.sex] : "未填写"}</span></div>
          <div className="profile-row"><span className="profile-row-key">年龄</span><span className="profile-row-val">{profile.age ? `${profile.age} 岁` : "未填写"}</span></div>
          <div className="profile-row"><span className="profile-row-key">职业</span><span className="profile-row-val">{profile.occupation || "未填写"}</span></div>
          <div className="profile-row"><span className="profile-row-key">身高</span><span className="profile-row-val">{profile.height_cm ? `${profile.height_cm} cm` : "未填写"}</span></div>
          <div className="profile-row"><span className="profile-row-key">体重</span><span className="profile-row-val">{profile.weight_kg ? `${profile.weight_kg} kg` : "未填写"}</span></div>
        </div>
      </div>

      <div className="profile-section">
        <h4 className="section-title">健康目标</h4>
        <div className="profile-rows">
          <div className="profile-row"><span className="profile-row-key">目标</span><span className="profile-row-val">{profile.goal ? GOAL_LABEL[profile.goal] : "未填写"}</span></div>
          <div className="profile-row"><span className="profile-row-key">活动量</span><span className="profile-row-val">{profile.activity ? ACTIVITY_LABEL[profile.activity] : "未填写"}</span></div>
          <div className="profile-row"><span className="profile-row-key">每日目标热量</span><span className="profile-row-val">{profile.target_kcal ? `${profile.target_kcal} kcal` : "未填写"}</span></div>
        </div>
      </div>

      <div className="profile-section">
        <h4 className="section-title">饮食禁忌</h4>
        {profile.taboos && profile.taboos.length > 0 ? (
          <div className="profile-tags">
            {profile.taboos.map((t, i) => (
              <span className="profile-tag taboo" key={i}>{t}</span>
            ))}
          </div>
        ) : (
          <div className="profile-empty-hint">暂无禁忌</div>
        )}
      </div>

      <div className="profile-section">
        <h4 className="section-title">口味偏好</h4>
        {profile.preferences && profile.preferences.length > 0 ? (
          <div className="profile-tags">
            {profile.preferences.map((t, i) => (
              <span className="profile-tag pref" key={i}>{t}</span>
            ))}
          </div>
        ) : (
          <div className="profile-empty-hint">暂无偏好</div>
        )}
      </div>
    </div>
  );
}

function greeting() {
  const h = new Date().getHours();
  if (h < 5) return "夜深了";
  if (h < 11) return "早上好";
  if (h < 14) return "中午好";
  if (h < 18) return "下午好";
  return "晚上好";
}

export default function Chat({ initialToday, profile: initialProfile }: { initialToday: Today; profile: Profile | null }) {
  const [today, setToday] = useState<Today>(initialToday);
  const [profile, setProfile] = useState<Profile | null>(initialProfile);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [loading, setLoading] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [currentTab, setCurrentTab] = useState<"chat" | "report" | "profile">("chat");
  const [activeHeaderIndex, setActiveHeaderIndex] = useState(0);
  const touchStartY = useRef(0);
  const isTransitioning = useRef(false);

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartY.current = e.touches[0].clientY;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    const deltaY = touchStartY.current - e.changedTouches[0].clientY;
    if (Math.abs(deltaY) > 30) {
      if (deltaY > 0 && activeHeaderIndex < 1) {
        setActiveHeaderIndex(1);
      } else if (deltaY < 0 && activeHeaderIndex > 0) {
        setActiveHeaderIndex(0);
      }
    }
  };

  const handleWheel = (e: React.WheelEvent) => {
    if (isTransitioning.current) return;
    if (Math.abs(e.deltaY) > 10) {
      if (e.deltaY > 0 && activeHeaderIndex < 1) {
        setActiveHeaderIndex(1);
        triggerCooldown();
      } else if (e.deltaY < 0 && activeHeaderIndex > 0) {
        setActiveHeaderIndex(0);
        triggerCooldown();
      }
    }
  };

  const triggerCooldown = () => {
    isTransitioning.current = true;
    setTimeout(() => {
      isTransitioning.current = false;
    }, 400);
  };

  const breakfastMeal = today.meals.find((m) => m.meal_type === "breakfast");
  const lunchMeal = today.meals.find((m) => m.meal_type === "lunch");
  const dinnerMeal = today.meals.find((m) => m.meal_type === "dinner");

  // 优先显示成品菜名（dishes）；老数据没有 dishes 时回退到食材名（items），再没有则 kcal。
  const mealDishes = (m?: Today["meals"][number]) => {
    const dishes = (m?.dishes || []).filter(Boolean);
    if (dishes.length > 0) return dishes.join("、");
    const names = (m?.items || []).map((it) => it.name).filter(Boolean);
    if (names.length > 0) return names.join("、");
    const kcal = Math.round(m?.total?.kcal || 0);
    return kcal > 0 ? `${kcal} kcal` : "";
  };

  const breakfastText = mealDishes(breakfastMeal);
  const lunchText = mealDishes(lunchMeal);
  const dinnerText = mealDishes(dinnerMeal);

  const targetKcal = today.target || 1500;
  const targetProtein = Math.round((targetKcal * 0.25) / 4);
  const targetCarb = Math.round((targetKcal * 0.50) / 4);
  const targetFat = Math.round((targetKcal * 0.25) / 9);
  const scrollRef = useRef<HTMLDivElement>(null);

  const [historyDays, setHistoryDays] = useState<any[]>([]);

  // 档案必填项（算每日热量的 6 项）是否齐全，决定是否进新用户建档引导。
  const profileComplete = !!(
    profile &&
    profile.sex &&
    profile.age > 0 &&
    profile.height_cm > 0 &&
    profile.weight_kg > 0 &&
    profile.activity &&
    profile.goal
  );

  // 新用户首次打开（档案不完整）→ 让 AI 主动开场建档，只触发一次。
  const kickedOff = useRef(false);
  useEffect(() => {
    if (!profileComplete && !kickedOff.current && msgs.length === 0) {
      kickedOff.current = true;
      kickoffOnboarding();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profileComplete]);

  useEffect(() => {
    fetch("/api/history")
      .then((res) => res.json())
      .then((data) => {
        if (data?.days) {
          setHistoryDays(data.days);
        }
      })
      .catch((err) => console.error(err));
  }, []);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [msgs, loading]);

  // Combined calculations
  const todayStr = new Date().toLocaleDateString("en-CA");
  const todayEntry = {
    date: todayStr,
    kcal: today.totals.kcal,
    target: today.target,
    over_target: today.totals.kcal > today.target,
    meals: today.meals.map((m) => ({ meal_type: m.meal_type, kcal: m.total.kcal })),
  };
  const combinedDays = [
    ...historyDays.filter((d: any) => d.date !== todayStr),
    todayEntry,
  ];

  const datesGrid: string[] = [];
  const dateObj = new Date();
  const dayOfWeek = dateObj.getDay();
  const diffToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
  const currentMonday = new Date(dateObj.getTime() - diffToMonday * 24 * 60 * 60 * 1000);
  const gridStartDate = new Date(currentMonday.getTime() - 11 * 7 * 24 * 60 * 60 * 1000);

  for (let i = 0; i < 84; i++) {
    const d = new Date(gridStartDate.getTime() + i * 24 * 60 * 60 * 1000);
    datesGrid.push(d.toLocaleDateString("en-CA"));
  }

  const columns: string[][] = [];
  for (let c = 0; c < 12; c++) {
    columns.push(datesGrid.slice(c * 7, (c + 1) * 7));
  }

  const daysMap = new Map<string, any>();
  combinedDays.forEach((d) => daysMap.set(d.date, d));

  function apply(ev: any) {
    if (ev.type === "today") {
      setToday(ev.data);
      return;
    }
    if (ev.type === "profile") {
      // AI 通过聊天建档/改档后，同步最新档案（否则档案页/建档完成态停在旧状态）
      if (ev.data) setProfile(ev.data);
      return;
    }
    setMsgs((prev) => {
      const copy = [...prev];
      const last = { ...copy[copy.length - 1] };
      if (ev.type === "text") last.text = (last.text || "") + ev.delta;
      else if (ev.type === "reset") last.text = ""; // 护栏拦下假声明：清掉已流式文本，等模型重写
      else if (ev.type === "step") last.steps = [...(last.steps || []), ev.label];
      else if (ev.type === "meal") last.meal = ev.data;
      else if (ev.type === "recommend") last.recommend = ev.data;
      else if (ev.type === "error") last.text = (last.text || "") + `（出错了：${ev.message}）`;
      copy[copy.length - 1] = last;
      return copy;
    });
  }

  async function send(text: string, image?: OutImage) {
    setMsgs((m) => [
      ...m,
      { role: "user", text, photo: image?.preview },
      { role: "agent", text: "", steps: [], meal: null, recommend: null },
    ]);
    await streamChat({
      text,
      image: image ? { media_type: image.media_type, data: image.data } : undefined,
    });
  }

  // 新用户建档开场：不推用户气泡，只推一条 agent 占位气泡，让 AI 主动开口。
  async function kickoffOnboarding() {
    setMsgs((m) => [...m, { role: "agent", text: "", steps: [], meal: null, recommend: null }]);
    await streamChat({ kickoff: "onboarding" });
  }

  async function streamChat(body: Record<string, unknown>) {
    setLoading(true);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.body) throw new Error("no body");
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let nl: number;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (line) apply(JSON.parse(line));
        }
      }
    } catch {
      apply({ type: "text", delta: "（网络开小差了，再试一次？）" });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="app-bg">
      <div className="phone">
        <div className="notch" />

        {/* 侧边抽屉 */}
        <div className={`drawer-overlay ${drawerOpen ? "open" : ""}`} onClick={() => setDrawerOpen(false)} />
        <div className={`drawer ${drawerOpen ? "open" : ""}`}>
          <div className="drawer-header">
            <div className="drawer-avatar">
              <img src="/avatars/tomato.png" alt="用户" />
            </div>
            <div className="drawer-user-info">
              <h3>小苏</h3>
              <p>瘦了么高级会员</p>
            </div>
          </div>
          <div
            className="drawer-heatmap"
            onClick={() => {
              setCurrentTab("report");
              setDrawerOpen(false);
            }}
            title="点击查看详细数据报告"
          >
            <div className="drawer-heatmap-grid">
              {columns.map((weekDates, colIdx) => (
                <div className="drawer-heatmap-column" key={colIdx}>
                  {weekDates.map((dateStr) => {
                    const log = daysMap.get(dateStr);
                    let levelClass = "level-0";
                    if (log && log.kcal > 0) {
                      const target = log.target || today.target || 1500;
                      const ratio = log.kcal / target;
                      if (log.kcal > target) {
                        levelClass = "level-over";
                      } else {
                        if (ratio < 0.4) levelClass = "level-1";
                        else if (ratio < 0.75) levelClass = "level-2";
                        else levelClass = "level-3";
                      }
                    }
                    return <div className={`drawer-heatmap-cell ${levelClass}`} key={dateStr} />;
                  })}
                </div>
              ))}
            </div>
          </div>
          <div className="drawer-menu">
            <a
              className={`drawer-item ${currentTab === "chat" ? "active" : ""}`}
              onClick={() => {
                setCurrentTab("chat");
                setDrawerOpen(false);
              }}
            >
              <svg className="drawer-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
              </svg>
              智能助理
            </a>
            <a
              className={`drawer-item ${currentTab === "report" ? "active" : ""}`}
              onClick={() => {
                setCurrentTab("report");
                setDrawerOpen(false);
              }}
            >
              <svg className="drawer-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <line x1="18" y1="20" x2="18" y2="10"/>
                <line x1="12" y1="20" x2="12" y2="4"/>
                <line x1="6" y1="20" x2="6" y2="14"/>
              </svg>
              减脂报告
            </a>
            <a
              className={`drawer-item ${currentTab === "profile" ? "active" : ""}`}
              onClick={() => {
                setCurrentTab("profile");
                setDrawerOpen(false);
              }}
            >
              <svg className="drawer-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/>
                <circle cx="12" cy="7" r="4"/>
              </svg>
              用户档案
            </a>
            <a className="drawer-item" onClick={() => setDrawerOpen(false)}>
              <svg className="drawer-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="10"/>
                <circle cx="12" cy="12" r="6"/>
                <circle cx="12" cy="12" r="2"/>
              </svg>
              目标设置
            </a>
            <a className="drawer-item" onClick={() => setDrawerOpen(false)}>
              <svg className="drawer-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/>
                <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>
              </svg>
              膳食百科
            </a>
            <a className="drawer-item" onClick={() => setDrawerOpen(false)}>
              <svg className="drawer-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="3"/>
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>
              </svg>
              个性化设置
            </a>
            <a
              className="drawer-item"
              onClick={async () => {
                if (!confirm("体验新用户引导？这会清空当前档案，由 AI 重新带你建档（饮食/体重记录会保留）。")) return;
                await fetch("/api/profile", { method: "DELETE" });
                window.location.reload();
              }}
            >
              <svg className="drawer-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/>
                <path d="M3 3v5h5"/>
              </svg>
              体验新用户引导
            </a>
          </div>
          <div className="drawer-footer">瘦了么 v1.0.0</div>
        </div>

        {currentTab === "chat" ? (
          <>
            <header className="header">
              <div className="nav-bar">
                <button className="user-btn" onClick={() => setDrawerOpen(true)} title="菜单">
                  <svg width="18" height="14" viewBox="0 0 18 14" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path d="M1 1H17M1 7H17M1 13H17" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                  </svg>
                </button>
                <div className="app-title">瘦了么</div>
                <div className="nav-placeholder" />
              </div>
              <div 
                className="today"
                onTouchStart={handleTouchStart}
                onTouchEnd={handleTouchEnd}
                onWheel={handleWheel}
              >
                <ProgressRing target={today.target} consumed={today.totals.kcal} remaining={today.remaining} />
                <div className="meta">
                  <div className="meta-slider" style={{ transform: `translateY(-${activeHeaderIndex * 84}px)` }}>
                    {/* Slide 0: 三大营养素 */}
                    <div className="macro-list">
                      {/* 蛋白质 */}
                      <div className="macro-item">
                        <span className="macro-name">蛋白质</span>
                        <div className="macro-bar">
                          <div className="macro-progress protein" style={{ width: `${Math.min(100, ((today.totals.protein_g || 0) / Math.max(1, targetProtein)) * 100)}%` }} />
                        </div>
                        <span className="macro-val">
                          <span className="val-cur">{Math.round(today.totals.protein_g || 0)}g</span>
                          <span className="val-sep">/</span>
                          <span className="val-tgt">{targetProtein}g</span>
                        </span>
                      </div>
                      {/* 碳水 */}
                      <div className="macro-item">
                        <span className="macro-name">碳水</span>
                        <div className="macro-bar">
                          <div className="macro-progress carb" style={{ width: `${Math.min(100, ((today.totals.carb_g || 0) / Math.max(1, targetCarb)) * 100)}%` }} />
                        </div>
                        <span className="macro-val">
                          <span className="val-cur">{Math.round(today.totals.carb_g || 0)}g</span>
                          <span className="val-sep">/</span>
                          <span className="val-tgt">{targetCarb}g</span>
                        </span>
                      </div>
                      {/* 脂肪 */}
                      <div className="macro-item">
                        <span className="macro-name">脂肪</span>
                        <div className="macro-bar">
                          <div className="macro-progress fat" style={{ width: `${Math.min(100, ((today.totals.fat_g || 0) / Math.max(1, targetFat)) * 100)}%` }} />
                        </div>
                        <span className="macro-val">
                          <span className="val-cur">{Math.round(today.totals.fat_g || 0)}g</span>
                          <span className="val-sep">/</span>
                          <span className="val-tgt">{targetFat}g</span>
                        </span>
                      </div>
                    </div>

                    {/* Slide 1: 今日饮食 */}
                    <div className="meals-summary">
                      {/* 早餐 */}
                      <div className="meal-row">
                        <div className="meal-label">
                          <svg className="meal-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                            <circle cx="12" cy="12" r="5" />
                            <line x1="12" y1="1" x2="12" y2="3" />
                            <line x1="12" y1="21" x2="12" y2="23" />
                            <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" />
                            <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
                            <line x1="1" y1="12" x2="3" y2="12" />
                            <line x1="21" y1="12" x2="23" y2="12" />
                            <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" />
                            <line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
                          </svg>
                          <span>早餐</span>
                        </div>
                        <span className={`meal-value ${breakfastText ? "recorded" : "empty"}`}>
                          {breakfastText || "未记录"}
                        </span>
                      </div>

                      {/* 午餐 */}
                      <div className="meal-row">
                        <div className="meal-label">
                          <svg className="meal-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                            <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                            <line x1="9" y1="3" x2="9" y2="21" />
                            <line x1="3" y1="9" x2="21" y2="9" />
                          </svg>
                          <span>午餐</span>
                        </div>
                        <span className={`meal-value ${lunchText ? "recorded" : "empty"}`}>
                          {lunchText || "未记录"}
                        </span>
                      </div>

                      {/* 晚餐 */}
                      <div className="meal-row">
                        <div className="meal-label">
                          <svg className="meal-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
                          </svg>
                          <span>晚餐</span>
                        </div>
                        <span className={`meal-value ${dinnerText ? "recorded" : "empty"}`}>
                          {dinnerText || "未记录"}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* 右侧垂直胶囊指示器 */}
                <div className="header-indicators">
                  <div 
                    className={`indicator-dot ${activeHeaderIndex === 0 ? "active" : ""}`} 
                    onClick={(e) => {
                      e.stopPropagation();
                      setActiveHeaderIndex(0);
                    }}
                  />
                  <div 
                    className={`indicator-dot ${activeHeaderIndex === 1 ? "active" : ""}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      setActiveHeaderIndex(1);
                    }}
                  />
                </div>
              </div>
            </header>

            <div className="chat" ref={scrollRef}>
              {msgs.length === 0 && profileComplete && (
                <div className="row">
                  <img className="ava-img" src="/avatars/eggplant.png" alt="瘦了么" />
                  <div className="bubble a" dangerouslySetInnerHTML={renderMarkdown("嗨，我是「瘦了么」～ 吃了啥拍给我看看，或者直接问我「中午吃点啥好」🍱")} />
                </div>
              )}

              {msgs.map((m, i) => {
                const isLast = i === msgs.length - 1;
                return m.role === "user" ? (
                  <div className="row me" key={i}>
                    <div className="ububble">
                      {m.photo && <img className="uphoto" src={m.photo} alt="" />}
                      {m.text && <div className="bubble b">{m.text}</div>}
                    </div>
                  </div>
                ) : (
                  <div className="row" key={i}>
                    <img className="ava-img" src="/avatars/eggplant.png" alt="瘦了么" />
                    <div className="agent-col">
                      {m.recommend && <RecommendCard data={m.recommend} />}
                      {m.text ? (
                        <div className="bubble a" dangerouslySetInnerHTML={renderMarkdown(m.text)} />
                      ) : isLast && loading ? (
                        <div className="bubble a typing">
                          <span />
                          <span />
                          <span />
                        </div>
                      ) : null}
                      {/* 报餐确认条：紧跟在 AI 文字回复之后，点确认才落库 */}
                      {m.meal && (
                        <MealConfirm
                          meal={m.meal}
                          onConfirmed={(t) => setToday(t)}
                          onCancel={() => {}}
                        />
                      )}
                      {m.steps && m.steps.length > 0 && (
                        <div className="steps">🔧 {Array.from(new Set(m.steps)).join(" · ")}</div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <Composer onSend={send} disabled={loading} />
          </>
        ) : currentTab === "profile" ? (
          <>
            <header className="header">
              <div className="nav-bar">
                <button className="user-btn" onClick={() => setCurrentTab("chat")} title="返回">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <line x1="19" y1="12" x2="5" y2="12"></line>
                    <polyline points="12 19 5 12 12 5"></polyline>
                  </svg>
                </button>
                <div className="app-title">用户档案</div>
                <div className="nav-placeholder" />
              </div>
            </header>
            <ProfileView profile={profile} onSaved={(p) => setProfile(p)} />
          </>
        ) : (
          <>
            <header className="header">
              <div className="nav-bar">
                <button className="user-btn" onClick={() => setCurrentTab("chat")} title="返回">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <line x1="19" y1="12" x2="5" y2="12"></line>
                    <polyline points="12 19 5 12 12 5"></polyline>
                  </svg>
                </button>
                <div className="app-title">数据报告</div>
                <div className="nav-placeholder" />
              </div>
            </header>
            <ReportView
              todayTarget={today.target}
              combinedDays={combinedDays}
              columns={columns}
              daysMap={daysMap}
            />
          </>
        )}
      </div>
    </div>
  );
}
