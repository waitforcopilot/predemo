# predemo · 售前 Demo 生成平台（Node.js 核心）

对话 → 生成可演示原型 → 版本永不覆盖 → 版本对比 → Playwright 走查脚本 → 导出源码与需求单。

**核心设计**：模型**不产出整页 HTML**，只产出「视图规格 JSON」，页面由内置设计系统 `design.mjs` 渲染。
好处：跨模型质量下限一致、样式统一可运维、校验可精确到结构而不只是"能打开"。

---

## 1. 目录

```
predemo/
├── bin/predemo.mjs          CLI：new / say / list / diff / export / check / serve
├── src/
│   ├── server.mjs           服务端：REST + SSE + 短链 /d/{token} + 控制台页面路由
│   ├── console.mjs          控制台 UI：项目列表 / 工作台（左会话·中对话·右版本预览）
│   ├── core.mjs             生成主流程、14 项校验、diff、导出、Playwright 生成
│   ├── design.mjs           设计系统：视图规格 → 页面（侧栏/hash 路由/图表/需求抽屉）
│   ├── store.mjs            workspace / session / version / token 落盘
│   ├── prompt.mjs           六槽位提示词 + JSON 解析（spec 契约）
│   ├── providers.mjs        ark（HTTP）/ cli（spawn）/ mock
│   └── mock.mjs             离线规格生成器（8 视图 / 45+ 需求）
├── scripts/
│   ├── fake-arkcli.mjs      假 CLI，验证 CLI 通道
│   ├── mobile-check.mjs     375px 真实渲染检查
│   └── shot.mjs             多状态截图
├── test/e2e.mjs             端到端测试
└── data/                    运行时数据（版本、token、导出物）
```

## 2. 控制台（浏览器入口）

```
GET /                          项目列表（每个 workspace 一张卡，显示会话/版本数、最近产出）
GET /w/{wid}                   工作台（未选会话）
GET /w/{wid}/s/{sid}/          工作台（选中会话）：左栏会话 · 中间对话流+底部输入框 · 右侧版本列表+预览
```

工作台能力：
- **对话即生成**：底部输入框 → SSE 流式（context → model → validate → write → final），每轮落一个新版本，旧版本不动；
- **版本面板**：新→旧列表，`预览 / 与上一版对比 / 导出源码`，可切桌面(1280 整页缩放) / 移动(390)；
- **项目隔离**：顶部下拉切换 workspace，各项目会话与版本互不可见；
- 生成中显示阶段；校验不通过直接报错并列出失败项，不写坏页面。

## 3. 跑起来

```bash
node bin/predemo.mjs new "某集团" --customer "某集团人力资源部"
node bin/predemo.mjs say "人力资源系统薪酬管理模块，结合考勤、加班、工时、社保公积金标准，做出应用页面以便征集功能需求和数据源需求"
node bin/predemo.mjs diff v001 v002
node bin/predemo.mjs export v002
node bin/predemo.mjs serve            # http://127.0.0.1:8787
```

## 4. 视图规格契约（模型输出）

```json
{
  "title": "…", "subtitle": "…",
  "views": [{ "id": "overview", "name": "薪酬总览", "icon": "◎", "hint": "…",
              "sections": [ { "type": "kpi", "items": [...] }, { "type": "bars", ... } ] }],
  "requirements": [ {...功能}, {...数据源, source/fields/caliber/freq/availability}, {...待决策} ],
  "notes": ["本轮变化"]
}
```

section 支持 8 种：`kpi / table / bars / donut / timeline / list / note / split`。
渲染器负责：左侧导航 + hash 直达、KPI 卡、表格（滚动+状态色）、柱状图（相对基线缩放）、环图、时间线、卡片组、双栏；
底部「需求清单」抽屉：按类型/优先级筛选、逐条勾选、全选、现场新增、一键复制评审纪要。

## 5. 模型通道（已接真模型）

当前默认 `PREDEMO_PROVIDER=ark`，接的是火山方舟推理接入点：

```bash
PREDEMO_PROVIDER=ark \
ARK_API_KEY=ark-xxxx \
ARK_MODEL=ep-20261129092133-qwmph   # Doubao-Seed-2.1-turbo
ARK_THINKING=off ARK_MAX_TOKENS=32000 ARK_TIMEOUT_MS=600000
```

- 实测一轮（薪酬模块整份规格）：**约 4.5 分钟**，52 KB 页面 / 10 视图 / 47 条需求，14 项校验全过
- 每轮 token 用量写入 `manifest.usage`，工作台消息与版本行都显示 `xx k tokens · xx s`
- `mode: spec`（模型出规格、设计系统渲染）与 `mode: html`（模型直出整页，兜底路径）都支持
- mock 仍可用：请求体传 `{"provider":"mock"}` 或环境变量切回，用于离线回归

## 6. 模型通道（旧：离线/CLI）

| provider | 触发 | 说明 |
|---|---|---|
| `mock` | 无配置默认 | 离线规格生成，链路验证 + 质量基线 |
| `ark` | `ARK_API_KEY` + `ARK_MODEL` | 直连 `/api/v3/chat/completions` |
| `cli` | `PREDEMO_CLI_CMD="arkcli chat --model ep-xxx"` | 提示词走 stdin、输出走 stdout |

## 7. 校验器（14 项，不过不落盘）

html 结构 / 标题 / **左侧导航 ≥8** / **hash 直达** / **图表 ≥2** / **需求抽屉与交互** / viewport / 无外网依赖 /
需求 ≥40 / **数据源 ≥15 且带 source+fields** / **待决策 ≥6** / 字段合法 / **P0 ≥5** / 视图规格 ≥8 视图。

## 8. 实测（2026-11-29，本机 Chrome 真跑）

```
node test/e2e.mjs       → 11 组断言全过；页面 40KB（旧版 7KB）
生成的 Playwright spec  → 11 用例全过（8 视图切换 + 抽屉筛选勾选 + 无 console error + 无横向溢出）
375px 移动端            → overflow=0，8 个导航项、46 条需求可开抽屉
diff v001→v002          → HTML +11/-7 行，需求 45→46（新增 1）
```

## 9. 实测补充：工作台

Playwright 真跑（新建项目 → 新建会话 → 连发两轮）：
- 第一轮 60s 内出 `v001`，版本面板 1 行、侧栏同步「1 个版本 · v001」；
- 第二轮出 `v002`，版本面板 2 行、首行 `v002 8 视图 / 46 需求`；
- 预览 iframe 自动切到最新版；移动模式 390px；控制台零报错。

## 10. 还没做

- 鉴权与客户隔离（控制台只绑 127.0.0.1，靠 SSH 隧道）
- 需求勾选结果写回 `acceptedRequirements` 并进入下一轮提示词
- 多轮上下文压缩（当前历史只留最近 6 轮）
- 视觉核对（取决于模型是否支持多模态）
- 生产部署：Nginx 反代 + `/d/{token}` 独立 location + PM2/systemd

### 多轮迭代的稳定性（2026-11-29 追加）

真模型的坑在于：每轮都重新编号、重写需求措辞，导致「版本差异」失效、输出容易截断。现在做了三件事。

1. **上一版清单回灌**：`buildPrompt` 把上一版 45 条需求以 `id | 类型 | 优先级 | 标题` 喂回模型，要求沿用编号与标题、新增顺延。实测第四轮起编号稳定，新增 6 条、变更 16 条，不再全量飘红。
2. **变更只认硬信息**：优先级/类型/来源系统/字段清单/更新频率/口径/可用性变化、或标题相似度 < 0.5 才标「变更」；描述被润色不算。否则每轮都是「变更 43」，信号等于没有。
3. **失败自动修一次**：校验不过、或模型输出不是合法 JSON（常见是被截断），自动带失败清单重问一次，SSE 多一个 `repair` 事件，控制台会提示「校验未过（xx），正在自动修正」。

### turbo 与 pro 的实测对比（同一份薪酬需求）

| | turbo `ep-20261129092133-qwmph` | pro `ep-20261129091443-b4mf8` |
|---|---|---|
| 单轮产出 | 43–57 条需求 / 10 视图 | 45 条需求 / 10 视图 |
| 模型耗时 | 162–200s | 376s（含一次自动修复，单次约 200s） |
| token | 11.8–14.3k | 27.5k（两次调用合计） |
| 一次通过率 | 5 轮里 3 次一次过，2 次触发重试/截断 | 首次即「字段合法性」不过，修复后通过 |
| 观感 | 数字偏大（全集团口径随手编）、KPI 三张 | 指标分五张（人均应发、待处理异常等），金额量级更可信，表头带「10 视图 / 45 需求 / 30 项 P0」 |

结论：**pro 的输出更适合客户现场直接讲**，代价是耗时翻倍、token 翻倍；turbo 适合当草稿机快速迭代结构，定稿前用 pro 重跑一版。
Maintenance note: This repository records open-source contribution attribution.
