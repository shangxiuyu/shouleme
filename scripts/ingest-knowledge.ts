// 把 data/knowledge-seed.json 重新向量化并写入本地 SQLite 的 knowledge 表。
// 通常不用手动跑——首次知识检索会自动灌库。改了种子内容后想刷新时再用：
//   npm run ingest:knowledge
import "dotenv/config";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { getDb } from "../lib/db/sqlite";
import { embed } from "../lib/rag/embed";

const __dirname = dirname(fileURLToPath(import.meta.url));

async function main() {
  if (!process.env.DASHSCOPE_API_KEY) throw new Error("缺 DASHSCOPE_API_KEY（嵌入要用）");

  const db = getDb();
  db.prepare("DELETE FROM knowledge").run(); // 全量重灌
  const rows = JSON.parse(readFileSync(join(__dirname, "../data/knowledge-seed.json"), "utf8"));
  const ins = db.prepare("INSERT INTO knowledge (category, content, embedding) VALUES (?,?,?)");
  for (const r of rows) {
    const embedding = await embed(r.content);
    ins.run(r.category, r.content, JSON.stringify(embedding));
    console.log("✓", r.category, "—", r.content.slice(0, 20) + "…");
  }
  console.log(`完成，共 ${rows.length} 条，已写入本地 data/shoule.db。`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
