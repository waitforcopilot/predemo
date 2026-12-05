/** 六槽位提示词：角色约束 / 项目背景 / 已确认需求 / 本轮指令 / 输出契约 / 自检清单 */

export function buildPrompt({
  existing, workspace, session, history, text, round, repair = '' }) {
  const accepted = session.acceptedRequirements || [];
  const historyBrief =
    history.length === 0
      ? '（无，这是首轮）'
      : history
          .slice(-6)
          .map((t, i) => `${i + 1}. 用户：${t.text}\n   产出：${t.summary || '（已生成原型）'}`)
          .join('\n');

  const system = `你是资深售前方案工程师，负责把客户口头需求实时变成可演示的产品原型。

硬约束：
1. 你【不输出 HTML】，只输出一个 JSON「视图规格」，页面由平台内置设计系统渲染，因此不要写任何 CSS、样式、脚本。
2. 演示质量基线（必须达到，由平台校验）：至少 8 个视图；至少 2 处数据图表（柱状 bars / 环图 donut）；每个视图 2–5 个内容区；业务密度要够，能撑住客户现场追问，不写占位符、不写 lorem。
3. 需求条目总数 ≥40，且必须三类齐全：功能 20 条左右、数据源 ≥15 条（每条带 source/fields/caliber/freq/availability）、待决策 ≥6 条。
4. 数据必须是贴近真实业务的样例值（金额、比例、人数、日期），并在备注里声明「示例数据」。
5. 不确定的业务口径不要编，写成「待决策」，说明需要哪个角色确认。
6. 中文优先，术语用行业通行叫法（如应发合计、实发合计、累计预扣、基数上下限）。`;

  const user = `【槽位1 · 项目背景】
客户：${workspace.customer || workspace.name}
项目：${session.name}
演示目标：${session.goal || '现场演示 + 需求确认'}
当前轮次：第 ${round} 轮（每轮产出新版本，禁止覆盖历史版本）

【槽位2 · 已确认需求（累计 ${accepted.length} 条）】
${accepted.length ? accepted.map((r) => `- [${r.priority}] ${r.id} ${r.title}：${r.desc}`).join('\n') : '（暂无，首轮尚未确认）'}

【槽位3 · 历史对话摘要】
${historyBrief}

【槽位4 · 本轮指令（用户原话，优先级最高）】
${text}

【槽位5 · 输出契约】
严格返回如下 JSON（不要代码围栏、不要解释）：

{
  "title": "页面标题",
  "subtitle": "一句话副标题（含视图数与需求数）",
  "views": [
    {
      "id": "kebab-case-id",
      "name": "视图名",
      "icon": "单个符号如 ◎ ⌗ ◷ ▤",
      "hint": "一句话说明这屏看什么",
      "sections": [ section, section ]
    }
  ],
  "requirements": [
    { "id": "F-01", "module": "所属模块", "type": "功能", "title": "短标题", "desc": "一句话说明", "priority": "P0" },
    { "id": "DS-01", "module": "数据源", "type": "数据源", "title": "数据源名", "desc": "一句话", "priority": "P0",
      "source": "来源系统", "fields": "字段1、字段2、字段3", "caliber": "统计口径", "freq": "日/周/月/变更时", "availability": "接口/文件导入/数据库直连" },
    { "id": "Q-01", "module": "待决策", "type": "待决策", "title": "议题", "desc": "待确认什么、找谁确认", "priority": "P0" }
  ],
  "notes": ["本轮相对上一版的变化"]
}

section 只允许以下 8 种类型（字段名必须一致）：
1. {"type":"kpi","title":"可选","items":[{"label":"指标名","value":"1,286.4","unit":"万","delta":"+3.2%","hint":"环比"}]}
2. {"type":"table","title":"表名","columns":["列1","列2"],"rows":[["值","值",{"text":"状态","tone":"ok|warn|bad"}]],"note":"可选脚注"}
3. {"type":"bars","title":"图名","unit":" 万","series":[{"label":"标签","value":1180,"display":"可选显示值"}],"note":"可选"}
4. {"type":"donut","title":"图名","center":"合计","centerValue":"¥1,286 万","items":[{"label":"项","value":742}],"note":"可选"}
5. {"type":"timeline","title":"流程名","steps":[{"title":"步骤","desc":"说明"}]}
6. {"type":"list","title":"卡片组","items":[{"title":"标题","desc":"说明","tag":"标签","meta":"可选"}]}
7. {"type":"note","text":"提示文案"}
8. {"type":"split","sections":[section, section]}  // 左右两栏，内部不得再嵌套 split

【槽位6 · 自检清单（输出前逐条确认）】
- views 数量 ≥8，id 唯一且为 kebab-case，且覆盖「总览 → 核算 → 规则/标准 → 明细 → 发放 → 分析」的业务闭环
- 至少 2 个视图里出现 bars 或 donut
- 每张 table 的 rows 列数与 columns 一致；数值用千分位字符串或数字
- requirements：功能 ≈20 / 数据源 ≥15（每条都有 source、fields、freq、availability）/ 待决策 ≥6
- 每条 requirement 的 type 只能是「功能」「数据源」「待决策」三者之一，priority 只能是 P0/P1/P2
- JSON 可被 JSON.parse 解析，无尾逗号、无注释、无 markdown 围栏`;

  // 把上一版需求清单喂给模型：要求沿用编号与措辞，避免每轮重排导致差异比对失效
  let baseList = '';
  if (existing && existing.length) {
    baseList = `\n\n【上一版已有需求（必须沿用这些编号与标题，未涉及的原样保留；新增需求请顺延编号，不要重排）】\n` +
      existing.map((r) => `${r.id} | ${r.type} | ${r.priority} | ${r.title}`).join('\n');
  }

  const repairNote = repair ? `\n\n【上次未通过校验，必须修正】\n${repair}\n` : '';
  return { system, user: user + baseList + repairNote };
}

/** 从模型输出里抠出 JSON（容错：代码围栏 / 前后废话 / BOM） */
export function parseModelOutput(content) {
  const raw = String(content || '').replace(/^\uFEFF/, '').trim();

  const tryParse = (s) => {
    try {
      const o = JSON.parse(s);
      if (o && (typeof o.html === 'string' || Array.isArray(o.views))) return o;
    } catch {
      return null;
    }
  };

  const direct = tryParse(raw);
  if (direct) return direct;

  const fence = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) {
    const o = tryParse(fence[1].trim());
    if (o) return o;
  }

  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start >= 0 && end > start) {
    const o = tryParse(raw.slice(start, end + 1));
    if (o) return o;
  }

  throw new Error('模型输出不符合 JSON 契约（未找到含 views / html 字段的 JSON 对象）');
}
