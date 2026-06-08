// RAG 检索（全本地）。食物营养走结构化精确匹配（见 lib/data/foods.ts），这里只做方法论语义检索。
import { searchKnowledgeLocal } from "./local";

/** 方法论知识语义检索：本地向量库（余弦相似度）。 */
export async function searchKnowledge(query: string, k = 3) {
  return searchKnowledgeLocal(query, k);
}
