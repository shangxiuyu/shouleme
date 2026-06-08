// 本地 SQLite（better-sqlite3）。一切都落本地 ./data/shoule.db：
// 业务数据（profiles/meals）+ 营养库（foods，1700 种）+ RAG 知识向量（knowledge）。无任何云端依赖。
import Database from "better-sqlite3";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** 匹配用归一：小写、去空白与括号字符（保留括号内文字）。 */
export const normFood = (s: string) =>
  (s || "").trim().toLowerCase().replace(/[\s()（）]/g, "");

let _db: Database.Database | null = null;

export function getDb(): Database.Database {
  if (_db) return _db;
  const dir = join(process.cwd(), "data");
  mkdirSync(dir, { recursive: true });
  const db = new Database(join(dir, "shoule.db"));
  db.pragma("journal_mode = WAL");
  db.exec(`
    CREATE TABLE IF NOT EXISTS profiles (
      user_id TEXT PRIMARY KEY,
      name TEXT, occupation TEXT,
      height_cm REAL, weight_kg REAL, age INTEGER, sex TEXT,
      activity TEXT, goal TEXT, target_kcal INTEGER,
      taboos TEXT, preferences TEXT, updated_at TEXT
    );
    CREATE TABLE IF NOT EXISTS meals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT, day TEXT, eaten_at TEXT, meal_type TEXT,
      note TEXT, photo_url TEXT,
      total_kcal INTEGER, protein_g REAL, carb_g REAL, fat_g REAL,
      items TEXT, dishes TEXT
    );
    CREATE INDEX IF NOT EXISTS meals_user_day ON meals(user_id, day);
    CREATE TABLE IF NOT EXISTS weight_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT, day TEXT, weight_kg REAL, recorded_at TEXT,
      UNIQUE(user_id, day)
    );
    CREATE INDEX IF NOT EXISTS weight_user_day ON weight_logs(user_id, day);
    CREATE TABLE IF NOT EXISTS knowledge (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category TEXT, content TEXT,
      embedding TEXT  -- JSON 数组，向量存本地
    );
    CREATE TABLE IF NOT EXISTS foods (
      name TEXT PRIMARY KEY,
      norm TEXT,
      kcal_100g REAL, protein_100g REAL, carb_100g REAL, fat_100g REAL
    );
    CREATE INDEX IF NOT EXISTS foods_norm ON foods(norm);
  `);
  
  // Dynamic migrations for name and occupation columns to prevent schema crash in existing db
  try {
    db.exec("ALTER TABLE profiles ADD COLUMN name TEXT");
  } catch (_) {}
  try {
    db.exec("ALTER TABLE profiles ADD COLUMN occupation TEXT");
  } catch (_) {}
  // 菜品名（成品菜，区别于拆解后的食材 items）。老库补列。
  try {
    db.exec("ALTER TABLE meals ADD COLUMN dishes TEXT");
  } catch (_) {}

  _db = db;
  seed(db);
  seedWeights(db);
  seedFoods(db);
  return db;
}

// 体重历史独立 seed（幂等）：即便 demo profile 已存在的老库，也能补上历史
function seedWeights(db: Database.Database) {
  const { n } = db.prepare("SELECT COUNT(*) AS n FROM weight_logs WHERE user_id=?").get("demo") as { n: number };
  if (n > 0) return;
  const has = db.prepare("SELECT 1 FROM profiles WHERE user_id=?").get("demo");
  if (!has) return;
  const wins = db.prepare(
    `INSERT OR IGNORE INTO weight_logs (user_id,day,weight_kg,recorded_at) VALUES (?,?,?,?)`
  );
  const weights = [
    { off: -90, kg: 71.2 }, { off: -72, kg: 70.5 }, { off: -60, kg: 70.1 },
    { off: -45, kg: 69.4 }, { off: -30, kg: 68.8 }, { off: -14, kg: 68.3 },
    { off: -7, kg: 68.1 }, { off: 0, kg: 68 },
  ];
  for (const w of weights) {
    const d = new Date();
    d.setDate(d.getDate() + w.off);
    wins.run("demo", localDay(w.off), w.kg, d.toISOString());
  }
}

// 首次建库时从 data/food-seed.json 灌入营养库（约 1700 种）
function seedFoods(db: Database.Database) {
  const { n } = db.prepare("SELECT COUNT(*) AS n FROM foods").get() as { n: number };
  if (n > 0) return;
  const path = join(process.cwd(), "data", "food-seed.json");
  const rows: any[] = JSON.parse(readFileSync(path, "utf8"));
  const ins = db.prepare(
    "INSERT OR IGNORE INTO foods (name,norm,kcal_100g,protein_100g,carb_100g,fat_100g) VALUES (?,?,?,?,?,?)"
  );
  const tx = db.transaction((items: any[]) => {
    for (const f of items) ins.run(f.name, normFood(f.name), f.kcal_100g, f.protein_100g, f.carb_100g, f.fat_100g);
  });
  tx(rows);
}

function localDay(offset = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return d.toLocaleDateString("en-CA"); // YYYY-MM-DD（本地时区）
}

// 首次建库时塞一个 demo 用户 + 两天过往饮食，方便演示 get_diet_history
function seed(db: Database.Database) {
  const has = db.prepare("SELECT 1 FROM profiles WHERE user_id=?").get("demo");
  if (has) return;

  db.prepare(
    `INSERT INTO profiles (user_id,name,occupation,height_cm,weight_kg,age,sex,activity,goal,target_kcal,taboos,preferences,updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`
  ).run(
    "demo", "小苏", "产品经理", 170, 68, 28, "male", "light", "lose", 1500,
    JSON.stringify(["香菜"]), JSON.stringify(["喜欢中餐", "口味偏清淡"]), new Date().toISOString()
  );

  const ins = db.prepare(
    `INSERT INTO meals (user_id,day,eaten_at,meal_type,note,photo_url,total_kcal,protein_g,carb_g,fat_g,items,dishes)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`
  );
  const past = [
    { off: -2, meal: "breakfast", kcal: 292, dishes: ["燕麦牛奶"], items: [{ name: "燕麦", grams: 50, kcal: 184 }, { name: "牛奶", grams: 200, kcal: 108 }] },
    { off: -2, meal: "lunch", kcal: 697, dishes: ["黄焖鸡米饭"], items: [{ name: "黄焖鸡", grams: 300, kcal: 465 }, { name: "米饭", grams: 200, kcal: 232 }] },
    { off: -1, meal: "breakfast", kcal: 341, dishes: ["煎蛋", "全麦面包"], items: [{ name: "鸡蛋", grams: 100, kcal: 144 }, { name: "全麦面包", grams: 80, kcal: 197 }] },
    { off: -1, meal: "lunch", kcal: 440, dishes: ["麻辣烫"], items: [{ name: "麻辣烫", grams: 400, kcal: 440 }] },
    { off: -1, meal: "dinner", kcal: 272, dishes: ["白灼鸡胸西兰花"], items: [{ name: "鸡胸肉", grams: 150, kcal: 200 }, { name: "西兰花", grams: 200, kcal: 72 }] },
  ];
  for (const m of past) {
    const d = new Date();
    d.setDate(d.getDate() + m.off);
    ins.run("demo", localDay(m.off), d.toISOString(), m.meal, null, null, m.kcal, 0, 0, 0, JSON.stringify(m.items), JSON.stringify(m.dishes));
  }
  // 体重历史由 seedWeights() 统一灌入（幂等，兼容老库）
}
