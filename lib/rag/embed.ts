// 文本嵌入：DashScope text-embedding-v3（1024 维，与 migration 的 vector(1024) 对齐），走 OpenAI 兼容口。
import { getClient } from "../llm";

export async function embed(text: string): Promise<number[]> {
  const res: any = await getClient().embeddings.create({
    model: "text-embedding-v3",
    input: text,
    dimensions: 1024,
  } as any);
  return res.data[0].embedding as number[];
}
