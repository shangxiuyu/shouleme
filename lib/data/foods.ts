// 本地结构化营养库（每 100g，约 1700 种，存 SQLite）。热量数字只来自这里，不做向量近似。
// 分层匹配：精确名 → 归一(去括号/空格/大小写) → 子串 → 二元字模糊。命中不了返回 found:false，
// 由上层让 LLM 显式「估算」兜底（见 SYSTEM prompt）。
import { getDb, normFood } from "../db/sqlite";

interface Row {
  name: string;
  kcal_100g: number;
  protein_100g: number;
  carb_100g: number;
  fat_100g: number;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

// 同物异名：口语词 → 库里的正式名（词根不同、字面匹配桥接不了的才需要）。键为归一后的形式，可按需扩充。
const ALIASES: Record<string, string> = {
  牛奶: "牛乳",
  番茄: "西红柿",
  马铃薯: "土豆",
  洋芋: "土豆",
  鸡胸肉: "鸡胸脯肉",
  鸡胸: "鸡胸脯肉",
  地瓜: "甘薯",
  红薯: "甘薯",
  番薯: "甘薯",
  圆白菜: "卷心菜",
  包菜: "卷心菜",
  // 烹饪油：口语通用词 → 豆油（各种食用油热量都≈899，拆菜时油是隐形热量大头，务必能查到）
  植物油: "豆油",
  食用油: "豆油",
  色拉油: "豆油",
  菜籽油: "豆油",
  食盐: "盐",
  // 高频主料的口语名 → 库里的正式名
  五花肉: "软五花",
  猪肉: "猪肉(瘦)",
  瘦肉: "猪肉(瘦)",
  里脊: "里脊(猪)",
};

// 二元字集合（中文按字切 2-gram；过短直接用单字集合）
function bigrams(s: string): Set<string> {
  const g = new Set<string>();
  if (s.length < 2) { if (s) g.add(s); return g; }
  for (let i = 0; i < s.length - 1; i++) g.add(s.slice(i, i + 2));
  return g;
}
function dice(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return (2 * inter) / (a.size + b.size);
}

let _allCache: Row[] | null = null;
function allFoods(): Row[] {
  if (!_allCache) {
    _allCache = getDb()
      .prepare("SELECT name,kcal_100g,protein_100g,carb_100g,fat_100g FROM foods")
      .all() as Row[];
  }
  return _allCache;
}

/** 返回命中行 + 置信度，或 null（让上层兜底）。 */
function match(query: string): { row: Row; confidence: number } | null {
  const db = getDb();
  let q = (query || "").trim();
  if (!q) return null;
  q = ALIASES[normFood(q)] ?? q; // 同物异名先翻译成库里的正式名
  const qn = normFood(q);

  // ① 精确名
  let row = db.prepare("SELECT * FROM foods WHERE name=?").get(q) as Row | undefined;
  if (row) return { row, confidence: 0.95 };

  // ② 归一精确（去括号/空格/大小写）
  row = db.prepare("SELECT * FROM foods WHERE norm=? ORDER BY length(name) LIMIT 1").get(qn) as Row | undefined;
  if (row) return { row, confidence: 0.9 };

  // ③ 带括号限定的变体：原词 + (…)，如 鸡蛋→鸡蛋(白皮)、米饭→米饭(蒸,粳米)。
  //    只认「原词(括号)」形态，不认词根延伸词（鸡蛋白/甘薯粉/花生酱 是另一种食物），避免误配。
  if (q.length >= 2) {
    const variety = db
      .prepare("SELECT * FROM foods WHERE name LIKE ? OR name LIKE ? ORDER BY length(name) LIMIT 1")
      .get(`${q}(%`, `${q}（%`) as Row | undefined;
    if (variety) return { row: variety, confidence: 0.85 };
  }

  // ④ 二元字模糊：全库打分取最高。阈值 0.7，且候选不得比查询短（杜绝复合菜→短食材的低估）。
  const qg = bigrams(qn);
  let best: Row | undefined;
  let bestScore = 0;
  for (const f of allFoods()) {
    const fn = normFood(f.name);
    if (fn.length < qn.length) continue; // 候选更短 → 多半是漏算配料的食材，跳过
    const s = dice(qg, bigrams(fn));
    if (s > bestScore) { bestScore = s; best = f; }
  }
  if (best && bestScore >= 0.7) return { row: best, confidence: round1(0.5 + bestScore * 0.3) };

  return null;
}

/** lookup_food 工具实现。 */
export function lookupFood(query: string, grams?: number) {
  const hit = match(query);
  if (!hit) return { found: false, query };

  const { row, confidence } = hit;
  const per100g = {
    kcal: row.kcal_100g,
    protein_g: row.protein_100g,
    carb_g: row.carb_100g,
    fat_g: row.fat_100g,
  };
  const result: Record<string, unknown> = {
    found: true,
    name: row.name,
    per100g,
    confidence,
    source: "local_db",
  };
  if (typeof grams === "number") {
    const k = grams / 100;
    result.portion = {
      grams,
      kcal: Math.round(per100g.kcal * k),
      protein_g: round1(per100g.protein_g * k),
      carb_g: round1(per100g.carb_g * k),
      fat_g: round1(per100g.fat_g * k),
    };
  }
  return result;
}
