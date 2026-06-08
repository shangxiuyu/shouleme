# 瘦了么 · 一个手搓 ReAct 的减肥饮食 Agent

> 不只是记录热量，而是**陪你做完每一个饮食决策**。
> 拍张照或说句话，它查营养库、算账、看你今天还剩多少额度，然后给你**一个具体建议**——而不是甩一份数据报告。

核心是一个**自己手写**的 ReAct 循环（Thought → Action → Observation），不依赖 LangChain 等 agent 框架。围绕「饮食决策」这条主链路做到极致：餐前给建议、餐后拍照记录、晚间复盘。

<p align="center">
  <img src="design/app-home.png" width="32%" alt="首页·今日进度" />
  <img src="design/app-home2.png" width="32%" alt="拍照记录" />
  <img src="design/app-qwen.png" width="32%" alt="对话推荐" />
</p>

---

## ✨ 它能做什么

- **拍照报餐**：传一张外卖照 → 自动认菜、拆食材、查营养、算热量、给晚餐建议
- **对话记账**：「我早上吃了俩鸡蛋一杯奶」→ 追问份量做法 → 生成待确认的记账卡
- **餐前决策**：「中午在公司附近吃啥」→ 结合今日剩余额度 + 禁忌 + 方法论，直接给推荐
- **晚间复盘**：基于过往真实记录，给反馈和明日计划
- **像聊天一样建档**：新用户不填表，朋友式对话问全身高体重目标，自动算每日热量目标

---

## 🧠 一个贯穿全局的设计原则：识别归模型，量化归工具

减肥产品的命脉是**信任**——用户不能接受 AI 编出来的热量数字。所以我们把职责切得很清楚：

| 谁来做 | 做什么 | 为什么 |
|---|---|---|
| **大模型** | 看图认菜、把「西红柿炒鸡蛋」拆成「番茄+鸡蛋+油」并估克数 | 识别和常识是模型的天然能力 |
| **工具** | 所有热量/营养**数字**（查库 + 算数） | 数字必须可信、可追溯，禁止 LLM 推算 |
| **服务端** | 当日累计、还剩多少额度的**加减** | 模型永远不做算术，杜绝算错 |

> 例：西红柿炒鸡蛋 = 番茄150g + 鸡蛋100g + 油10g ≈ 248kcal。
> 若把整道菜直接去库里模糊匹配，会错配成「西红柿」只算 20kcal。中餐的**油**是隐形热量大头，拆解必须算进去。

---

## 🏗️ 架构

```
        用户输入（文字 / 照片）
                │
   ┌────────────▼─────────────┐
   │   手搓 ReAct 主循环        │   lib/agent/loop.ts
   │   while 未完成：           │
   │     Thought → Action       │   ← 终止条件 / 上下文 / 工具分发都自己写
   │     → Observation          │
   └────────────┬─────────────┘
        分发 tool_use（可并行）
   ┌─────────┬──┴───┬──────────┐
   ▼         ▼      ▼          ▼
 营养库    方法论   Memory    （认菜由多模态
 lookup_  RAG向量  档案/记录    主模型直接做，
 food     检索     /历史        不做成工具）
   └─────────┴──────┴──────────┘
                │
        一个具体建议（流式输出 + 结构化卡片）
```

**关键工具集**（`lib/agent/tools.ts`）：

| 工具 | 职责 | 写库 |
|---|---|---|
| `lookup_food` | 查食材营养（分层精确匹配，不做向量近似） | ✗ |
| `log_meal` | 记一餐，**服务端求和**，生成待确认草稿 | ✅ |
| `calc_bmr_tdee` | 算基础代谢 / 每日热量目标（纯函数） | ✗ |
| `recommend_meal` | 结构化餐前推荐 | ✗ |
| `search_nutrition_knowledge` | 方法论向量检索（停滞期 / 外卖怎么选） | ✗ |
| `get_user_profile` / `get_today_log` / `get_diet_history` | 读记忆 | ✗ |
| `update_user_profile` | 改档案 / 体重 | ✅ |

---

## 🚀 快速开始

### Web 应用（推荐）

```bash
npm install
cp .env.example .env      # 填入 DASHSCOPE_API_KEY
npm run dev               # 打开 http://localhost:3000
```

拍照、发消息，agent 会查营养库、记账、给建议，顶部进度环实时更新。
数据全部存本地 SQLite（`data/shoule.db`），**无任何云端依赖**。

### 命令行 demo（只看循环在终端里转）

```bash
npm run demo
```

会打印每一步的 `🔧 工具调用` 和 `👁 返回`。demo 跑两轮：
1. 「我早上吃了两个鸡蛋和一杯牛奶」→ 触发 `lookup_food` + `log_meal`
2. 「中午有什么推荐」→ 触发 `get_today_log`，给出避开禁忌的具体建议

> 只需要一个 `DASHSCOPE_API_KEY`（阿里云百炼）。模型默认 `qwen3-vl-plus`（多模态 + 工具调用，拍照路径需要）；纯文本想省钱可在 `lib/agent/config.ts` 切 `qwen-plus`。

---

## 🍱 食物营养库（约 1700 种 · 食材级 · 本地精确匹配）

库是**食材级**的（番茄、鸡蛋、油），用户说的是**菜品**（西红柿炒鸡蛋）。所以流程是：

> **LLM 把菜拆成食材（各估克数，含油）→ 逐样 `lookup_food` 查表 → `log_meal` 服务端求和**

`lookup_food` **绝不做向量近似**（向量会把「红烧肉」配成「叉烧肉」报错数），走分层匹配：

1. 精确名 → ② 同物异名别名表（牛奶→牛乳、五花肉→软五花）→ ③ 带括号变体（鸡蛋→鸡蛋(白皮)）→ ④ 二元字模糊（阈值 0.7，候选不得比查询短）
2. 都没命中 → 返回 `found:false`，LLM 仅对那一样凭常识估算，且**必须标注「数据库没有，按经验估算」并给区间**
3. 数据来自 `data/food-seed.json`，首次建库自动灌入；改了种子跑 `npm run ingest:food`

## 🔎 RAG（减脂方法论 · 全本地向量检索）

停滞期 / 外卖 / 聚餐等方法论走本地向量检索：向量存本地 SQLite，纯 JS 余弦相似度，无云端向量库。

- 只要有 `DASHSCOPE_API_KEY`，首次检索自动把 `data/knowledge-seed.json` 嵌入入库
- 改了种子跑 `npm run ingest:knowledge` 刷新
- 嵌入用 DashScope `text-embedding-v3`（1024 维），这只是「算向量的 API」，向量本身全存本地

---

## 📁 目录结构

```
app/
  page.tsx              # 首页（服务端组件，注入今日数据）
  api/chat/route.ts     # /api/chat：跑 ReAct 循环（SSE 流式）
components/             # Chat / ProgressRing / MealCard / RecommendCard / Composer
lib/
  llm.ts                # provider 无关的 LLM client（换厂商只改这一层）
  agent/
    loop.ts             # ★ 手搓的 ReAct 主循环
    tools.ts            # 工具定义 + 分发
    config.ts           # SYSTEM prompt（行为铁律）+ 模型参数
  data/foods.ts         # 本地营养库匹配（分层精确/变体/模糊 + 别名表）
  rag/                  # 本地向量检索（embed / local / search）
  db/sqlite.ts          # 本地 SQLite（profiles/meals/foods/knowledge）
  memory/store.ts       # Memory 层（落本地 SQLite）
data/                   # SQLite 库 + 种子 JSON
scripts/demo.ts         # 命令行 demo
design/                 # 设计稿 + 截图
```

---

## 🧩 设计要点

- **provider 无关的手搓循环**：ReAct 循环 / 工具 / Memory / RAG 都不绑定厂商，换 LLM 只改 `lib/llm.ts` 一层。当前用 Qwen 走百炼 OpenAI 兼容口。
- **算数全在服务端**：`log_meal` 落库时算当日累计与剩余，模型不做加减。
- **两步确认（人在回路）**：`log_meal` 不立即写库，先在回复下方生成「确认入库」按钮，用户点了才落库。
- **结构化工具结果 → 前端卡片**：餐食卡由 `log_meal` 驱动，推荐卡由 `recommend_meal` 驱动。
- **聚焦饮食单核**：主动砍掉运动追踪等维度——减肥 80% 靠吃，专注才能把饮食决策体验做到极致。

---

## 🗺️ 路线图

- [x] M0 地基 + M1 ReAct 核心
- [x] M2 拍照识别（多模态认菜 + lookup_food + log_meal）
- [x] M3 RAG（全本地向量检索 · 首查自动灌库）
- [x] M4 前端（温暖陪伴风 UI · 流式输出 · 进度环 / 餐食卡 / 推荐卡 · ReAct 步骤 trace）
- [ ] 停滞期专项、真鉴权多用户、对话原文持久化

---

## 📚 文档

- 产品方案：[产品.md](产品.md)
- 技术方案（手搓 ReAct）：[技术方案.md](技术方案.md)
- 前端设计稿：[设计稿.md](设计稿.md)
- 从 0 到 1 复盘与提示词沉淀：[复盘-从0到1关键节点与提示词.md](复盘-从0到1关键节点与提示词.md)

---

## 🛠️ 技术栈

Next.js（App Router）· TypeScript · 手搓 ReAct（`openai` SDK 走 DashScope 兼容口）· better-sqlite3 · 本地向量检索

---

*数据全部存本地，无云端依赖。这是一个聚焦「饮食决策」主链路的 agent 工程实践样本。*
