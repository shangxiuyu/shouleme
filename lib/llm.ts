import OpenAI from "openai";

// 阿里云百炼（DashScope）OpenAI 兼容端点。懒加载：build 阶段不构造，缺 key 时也不报错。
let _client: OpenAI | null = null;

export function getClient(): OpenAI {
  if (!_client) {
    _client = new OpenAI({
      apiKey: process.env.DASHSCOPE_API_KEY,
      baseURL:
        process.env.DASHSCOPE_BASE_URL ||
        "https://dashscope.aliyuncs.com/compatible-mode/v1",
    });
  }
  return _client;
}

// 测试用注入点：允许单测塞入一个假 client（脚本化的流式响应），
// 从而确定性地验证 agent 主循环行为，不依赖真实 LLM。生产代码不调用。
export function __setClientForTest(fake: any) {
  _client = fake;
}
