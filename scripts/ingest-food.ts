// 把 data/food-seed.json（约 1700 种，由营养成分表 xlsx 导出）重灌进本地 SQLite 的 foods 表。
// 首次建库会自动灌入；改了种子后想刷新再手动跑：
//   npm run ingest:food
import "dotenv/config";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { getDb, normFood } from "../lib/db/sqlite";

const __dirname = dirname(fileURLToPath(import.meta.url));

function main() {
  const db = getDb();
  db.prepare("DELETE FROM foods").run(); // 全量重灌
  const rows: any[] = JSON.parse(readFileSync(join(__dirname, "../data/food-seed.json"), "utf8"));
  const ins = db.prepare(
    "INSERT OR IGNORE INTO foods (name,norm,kcal_100g,protein_100g,carb_100g,fat_100g) VALUES (?,?,?,?,?,?)"
  );
  const tx = db.transaction((items: any[]) => {
    for (const f of items) ins.run(f.name, normFood(f.name), f.kcal_100g, f.protein_100g, f.carb_100g, f.fat_100g);
  });
  tx(rows);
  const { n } = db.prepare("SELECT COUNT(*) AS n FROM foods").get() as { n: number };
  console.log(`完成，foods 表共 ${n} 种，已写入本地 data/shoule.db。`);
}

main();
