// 本地向量检索：向量存 SQLite，检索用纯 JS 余弦相似度。库很小（种子级），暴力算足够快。
// embedding 用 DashScope text-embedding-v3（算向量的 API），向量本身全部存本地，无云端数据库。
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { getDb } from "../db/sqlite";
import { embed } from "./embed";

function cosine(a: number[], b: number[]): number {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return dot / (Math.sqrt(na) * Math.sqrt(nb) || 1);
}

/** 知识表为空时，自动把 data/knowledge-seed.json 嵌入后写入本地库（一次性，免手动 ingest）。 */
async function ensureKnowledgeIngested(): Promise<void> {
  const db = getDb();
  const { n } = db.prepare("SELECT COUNT(*) AS n FROM knowledge").get() as { n: number };
  if (n > 0) return;

  const path = join(process.cwd(), "data", "knowledge-seed.json");
  const rows: { category: string; content: string }[] = JSON.parse(readFileSync(path, "utf8"));
  const ins = db.prepare("INSERT INTO knowledge (category, content, embedding) VALUES (?,?,?)");
  for (const r of rows) {
    const v = await embed(r.content);
    ins.run(r.category, r.content, JSON.stringify(v));
  }
}

/** 减脂方法论语义检索。无 DASHSCOPE_API_KEY 或出错时优雅返回 []。 */
export async function searchKnowledgeLocal(query: string, k = 3) {
  if (!process.env.DASHSCOPE_API_KEY) return [];
  try {
    await ensureKnowledgeIngested();
    const qv = await embed(query);
    const rows = getDb()
      .prepare("SELECT category, content, embedding FROM knowledge")
      .all() as { category: string; content: string; embedding: string }[];
    return rows
      .map((r) => ({ category: r.category, content: r.content, score: cosine(qv, JSON.parse(r.embedding)) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, k)
      .map(({ category, content }) => ({ category, content }));
  } catch (e) {
    console.error("searchKnowledgeLocal 失败：", e);
    return [];
  }
}
