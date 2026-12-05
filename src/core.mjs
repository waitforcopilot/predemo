import fs from 'node:fs';
import path from 'node:path';
import {
  createToken,
  dirs,
  ensureDir,
  getSession,
  getVersion,
  getWorkspace,
  listVersions,
  nextVersionNumber,
  saveSession,
  saveVersion,
  sessionPath,
  versionName,
} from './store.mjs';
import { buildPrompt, parseModelOutput } from './prompt.mjs';
import { generateMock } from './mock.mjs';
import { renderPage } from './design.mjs';
import { resolveProvider } from './providers.mjs';

const PUBLIC_BASE =
  process.env.PREDEMO_PUBLIC_BASE || `http://${process.env.HOST || '127.0.0.1'}:${process.env.PORT || 8787}`;

function emit(onEvent, stage, payload = {}) {
  if (typeof onEvent === 'function') onEvent({ stage, at: new Date().toISOString(), ...payload });
}

/* ------------------------------ 校验 ------------------------------ */

export function validatePrototype({ html, requirements, spec }) {
  const checks = [];
  const push = (name, ok, detail) => checks.push({ name, ok, detail });
  const reqs = requirements || [];

  push('html 结构完整', /<!DOCTYPE html>/i.test(html) && /<\/html>/i.test(html), `${html.length} 字符`);
  const title = (html.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || '';
  push('含页面标题', title.trim().length > 0, title.trim() || '缺失');

  const navs = (html.match(/class="nav-item/g) || []).length;
  push('左侧导航视图 ≥8', navs >= 8, `${navs} 个`);

  push('hash 直达路由', /href="#[a-z0-9-]+"/i.test(html), /href="#/i.test(html) ? '有' : '缺失');

  const charts = (html.match(/bar-track/g) || []).length + (html.match(/conic-gradient/g) || []).length;
  push('图表 ≥2 处', charts >= 2, `柱状/环图 ${charts} 处`);

  push(
    '需求抽屉与交互',
    /class="drawer"/.test(html) && /copyReqs/.test(html) && /data-f="/.test(html),
    /copyReqs/.test(html) ? '含筛选/勾选/复制纪要' : '缺失'
  );

  push('移动端 viewport', /<meta[^>]+name="viewport"/i.test(html), '');
  const ext = (html.match(/(src|href)="https?:\/\//g) || []).length;
  push('无外网依赖', ext === 0, ext ? `发现 ${ext} 处外链` : '全部内联');

  push('需求条目 ≥40', reqs.length >= 40, `${reqs.length} 条`);
  const src = reqs.filter((r) => r.type === '数据源');
  push('数据源带字段与来源', src.length >= 15 && src.every((r) => r.source && r.fields), `${src.length} 条`);
  push('待决策 ≥6', reqs.filter((r) => r.type === '待决策').length >= 6, `${reqs.filter((r) => r.type === '待决策').length} 条`);

  const bad = reqs.filter((r) => !r.id || !r.title || !r.type || !['P0', 'P1', 'P2'].includes(r.priority));
  push('字段合法性', bad.length === 0, bad.length ? `${bad.length} 条缺字段` : '全部合规');
  push('P0 核心诉求 ≥5', reqs.filter((r) => r.priority === 'P0').length >= 5, `P0=${reqs.filter((r) => r.priority === 'P0').length}`);

  if (spec) push('视图规格视图数 ≥8', (spec.views || []).length >= 8, `${(spec.views || []).length} 个`);

  const critical = checks.filter((c) => !c.ok);
  return { ok: critical.length === 0, checks, failed: critical.map((c) => c.name) };
}

/* -------------------------- 需求单 markdown -------------------------- */

export function renderRequirementsMd({ session, workspace, ver, manifest }) {
  const reqs = manifest.requirements || [];
  const byModule = new Map();
  reqs.forEach((r) => {
    const k = r.module || '未分类';
    if (!byModule.has(k)) byModule.set(k, []);
    byModule.get(k).push(r);
  });
  const lines = [
    `# ${workspace.name} · 需求确认单（${ver}）`,
    '',
    `- 客户：${workspace.customer || workspace.name}`,
    `- 项目：${session.name}`,
    `- 版本：${ver}（生成于 ${manifest.createdAt}）`,
    `- 模型：${manifest.provider}`,
    `- 需求总数：${reqs.length}（P0 ${reqs.filter((r) => r.priority === 'P0').length} / P1 ${reqs.filter((r) => r.priority === 'P1').length} / P2 ${reqs.filter((r) => r.priority === 'P2').length}）`,
    '',
  ];
  const fn = reqs.filter((r) => r.type === '功能');
  const src = reqs.filter((r) => r.type === '数据源');
  const dec = reqs.filter((r) => r.type === '待决策');

  if (fn.length) {
    lines.push('## 功能需求', '', '| 编号 | 模块 | 需求 | 说明 | 优先级 |', '|---|---|---|---|---|');
    fn.forEach((r) => lines.push(`| ${r.id} | ${r.module} | ${r.title} | ${r.desc} | ${r.priority} |`));
    lines.push('');
  }
  if (src.length) {
    lines.push(
      '## 数据源需求',
      '',
      '| 编号 | 数据源 | 来源系统 | 字段 | 口径 | 频率 | 可用性 | 优先级 |',
      '|---|---|---|---|---|---|---|---|'
    );
    src.forEach((r) =>
      lines.push(
        `| ${r.id} | ${r.title} | ${r.source || ''} | ${r.fields || ''} | ${r.caliber || ''} | ${r.freq || ''} | ${r.availability || ''} | ${r.priority} |`
      )
    );
    lines.push('');
  }
  if (dec.length) {
    lines.push('## 待客户确认口径', '', '| 编号 | 议题 | 待确认内容 | 优先级 |', '|---|---|---|---|');
    dec.forEach((r) => lines.push(`| ${r.id} | ${r.title} | ${r.desc} | ${r.priority} |`));
    lines.push('');
  }
  if (manifest.notes?.length) {
    lines.push('## 本轮变更', '');
    manifest.notes.forEach((n) => lines.push(`- ${n}`));
  }
  return lines.join('\n');
}

/* -------------------------- Playwright 脚本 -------------------------- */

export function renderSpec({ manifest, url, session }) {
  const views = manifest.views || [];
  const shot = 'test-results';
  return `// 由售前 Demo 平台自动生成 —— 版本 ${manifest.version}（${manifest.createdAt}）
// 运行：npx playwright test <本文件>  （确保已 npx playwright install chromium）
import { test, expect } from '@playwright/test';

const BASE = process.env.DEMO_BASE_URL || ${JSON.stringify(url || 'http://127.0.0.1:8787')};
const VIEWS = ${JSON.stringify(views, null, 2)};

test.describe(${JSON.stringify((session?.name || '售前演示') + ' · ' + manifest.version)}, () => {
  test('控制台无报错、无横向溢出', async ({ page }) => {
    const errors = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    expect(await page.title()).toBe(${JSON.stringify(manifest.title || '')});
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, '页面不应横向滚动').toBeLessThanOrEqual(2);
    expect(errors, '控制台不应有 error').toEqual([]);
  });

  for (const v of VIEWS) {
    test(\`视图 \${v.name} 可切换并截图\`, async ({ page }) => {
      await page.goto(BASE, { waitUntil: 'domcontentloaded' });
      await page.locator(\`.nav-item[data-target="\${v.id}"]\`).click();
      await expect(page.locator(\`#\${v.id}\`)).toBeVisible();
      await page.locator(\`#\${v.id}\`).screenshot({ path: \`${shot}/\${v.id}.png\` });
    });
  }

  test('需求抽屉：筛选、勾选、复制纪要', async ({ page }) => {
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await page.click('#openReqs');
    await expect(page.locator('.drawer')).toHaveClass(/open/);
    await page.click('[data-f="P0"]');
    const p0 = await page.locator('.req').count();
    expect(p0).toBeGreaterThan(0);
    await page.locator('.req input[type=checkbox]').first().check();
    await expect(page.locator('#copyReqs')).toBeEnabled();
  });

  test('需求面板可见', async ({ page }) => {
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await page.click('#openReqs');
    await expect(page.locator('.req').first()).toBeVisible();
  });
});
`;
}

function extractViews(html) {
  const out = [];
  const re = /<button[^>]*data-view="([^"]+)"[^>]*>([\s\S]*?)<\/button>/gi;
  let m;
  while ((m = re.exec(html))) {
    out.push({ key: m[1], label: m[2].replace(/<[^>]+>/g, '').trim() });
  }
  return out;
}

/* ------------------------------ 主流程 ------------------------------ */


/** 两段文字相似度（2-gram Jaccard），用于区分"真变更"与"模型改写措辞" */
function textSim(a, b) {
  const norm = (x) => String(x || '').replace(/\s+/g, '');
  const A = norm(a);
  const B = norm(b);
  if (A === B) return 1;
  if (!A || !B) return 0;
  const grams = (t) => {
    const m = new Map();
    for (let i = 0; i < t.length - 1; i += 1) {
      const g = t.slice(i, i + 2);
      m.set(g, (m.get(g) || 0) + 1);
    }
    return m;
  };
  const ga = grams(A);
  const gb = grams(B);
  let inter = 0;
  let union = 0;
  for (const [g, n] of ga) {
    const m = gb.get(g) || 0;
    inter += Math.min(n, m);
    union += Math.max(n, m);
  }
  for (const [g, n] of gb) if (!ga.has(g)) union += n;
  return union === 0 ? 0 : inter / union;
}

export async function generateVersion({ wid, sid, text, provider: providerName, onEvent }) {
  const session = getSession(wid, sid);
  const workspace = getWorkspace(wid);
  const round = nextVersionNumber(wid, sid);
  const ver = versionName(round);

  emit(onEvent, 'context', { round, ver });
  const history = (session.turns || []).map((t) => ({ text: t.text, summary: t.summary }));
  emit(onEvent, 'model', { provider: providerName || process.env.PREDEMO_PROVIDER || 'auto' });
  const provider = resolveProvider(providerName);

  const mergeUsage = (acc, u) => {
    if (!u) return acc;
    if (!acc) return { ...u };
    return {
      ...acc,
      prompt_tokens: (acc.prompt_tokens || 0) + (u.prompt_tokens || 0),
      completion_tokens: (acc.completion_tokens || 0) + (u.completion_tokens || 0),
      total_tokens: (acc.total_tokens || 0) + (u.total_tokens || 0),
    };
  };

  let prevReqs = [];
  try {
    prevReqs = getVersion(wid, sid, versionName(round - 1)).manifest.requirements || [];
  } catch {
    prevReqs = [];
  }

  let attempt = 0;
  let repair = '';
  let result = null;
  let usage = null;
  let modelMs = 0;
  let spec = null;
  let html = '';
  let requirements = [];
  let validation = null;
  let reqDelta = null;

  while (true) {
    const { system, user } = buildPrompt({
      workspace: { name: workspace.name, customer: workspace.customer || '' },
      session,
      history,
      text,
      round,
      repair,
      existing: prevReqs,
    });

    if (provider.name === 'mock') {
      result = generateMock({ text, round, history: history.map((h) => h.text) });
    } else {
      const t0 = Date.now();
      const res = await provider.call({ system, user });
      modelMs += Date.now() - t0;
      usage = mergeUsage(usage, res.usage);
      emit(onEvent, 'model-done', { ms: modelMs, usage });
      try {
        result = parseModelOutput(res.content);
      } catch (parseErr) {
        if (attempt >= 1) throw parseErr;
        attempt += 1;
        repair = '上一次输出被截断或不是完整 JSON。请重新输出**完整且合法**的 JSON：不要省略条目、不要加注释或围栏；desc 控制在 40 字以内以缩短篇幅；所有字符串正确转义。';
        emit(onEvent, 'repair', { attempt, failed: ['输出不是完整 JSON'] });
        continue;
      }
    }

    spec = null;
    html = '';
    requirements = [];

    if (Array.isArray(result.views) && result.views.length) {
      spec = result;
      requirements = Array.isArray(result.requirements) ? result.requirements : [];
    } else {
      html = String(result.html || '');
      requirements = Array.isArray(result.requirements) ? result.requirements : [];
    }

    // 与上一版对比，标记新增 / 变更，供需求抽屉高亮
    reqDelta = { added: [], changed: [], removed: [] };
    const prevVer = versionName(round - 1);
    try {
      const prev = getVersion(wid, sid, prevVer);
      const prevMap = new Map((prev.manifest.requirements || []).map((r) => [r.id, r]));
      const curMap = new Map(requirements.map((r) => [r.id, r]));
      const hardKeys = ['priority', 'type', 'source', 'fields', 'freq', 'caliber', 'availability'];
      for (const r of requirements) {
        const old = prevMap.get(r.id);
        if (!old) { reqDelta.added.push(r.id); continue; }
        // 只认"硬信息"变化（优先级/类型/来源/字段/频率/口径/可用性/标题重命名），
        // 描述措辞被模型润色不算变更，否则每轮都会全量飘红，信号失效
        const hardDiff = hardKeys.some((k) => String(old[k] ?? '').trim() !== String(r[k] ?? '').trim());
        const titleSim = textSim(old.title || '', r.title || '');
        if (hardDiff || titleSim < 0.5) reqDelta.changed.push(r.id);
      }
      for (const id of prevMap.keys()) if (!curMap.has(id)) reqDelta.removed.push(id);
    } catch {
      reqDelta = null;
    }

    if (spec) {
      spec.reqDelta = reqDelta;
      html = renderPage({
        spec,
        meta: { version: ver, provider: provider.name, title: result.title, brand: '售前演示 · 原型' },
      });
    }

    emit(onEvent, 'validate');
    validation = validatePrototype({ html, requirements, spec });
    if (validation.ok) break;

    if (provider.name === 'mock' || attempt >= 1) {
      const err = new Error(`原型未通过校验：${validation.failed.join('、')}`);
      err.validation = validation;
      throw err;
    }

    attempt += 1;
    repair = `上一次输出未通过校验：${validation.failed.join('、')}。请在保持整体结构的前提下修正，重新输出完整 JSON，且必须满足：视图 ≥8 个；需求 ≥40 条；每条数据源都要有 source(来源系统)、fields(字段清单)、freq(更新频率)、availability(可用性)；待决策 ≥6 条；P0 ≥5 条。`;
    emit(onEvent, 'repair', { attempt, failed: validation.failed });
  }

  const manifest = {
    version: ver,
    round,
    title: result.title || session.name,
    provider: provider.name,
    mode: spec ? 'spec' : 'html',
    createdAt: new Date().toISOString(),
    request: text,
    requirements,
    notes: result.notes || [],
    checks: validation.checks,
    views: spec ? (spec.views || []).map((v) => ({ id: v.id, name: v.name, icon: v.icon })) : extractViews(html),
    usage,
    modelMs,
    reqDelta: reqDelta ? { added: reqDelta.added.length, changed: reqDelta.changed.length, removed: reqDelta.removed.length } : null,
  };

  const token = createToken(wid, sid, ver);
  manifest.url = `${PUBLIC_BASE}/d/${token}`;

  emit(onEvent, 'write', { ver });
  const specScript = renderSpec({ manifest, url: manifest.url, session });
  const requirementsMd = renderRequirementsMd({ session, workspace, ver, manifest });
  saveVersion(wid, sid, ver, { html, requirementsMd, spec: specScript, manifest });

  session.current = { ver, token, url: manifest.url, at: manifest.createdAt };
  session.turns = [
    ...(session.turns || []),
    { text, ver, token, summary: `${requirements.length} 条需求 / ${manifest.views.length} 视图` },
  ];
  session.tokenUsage = (session.tokenUsage || 0) + Number(usage?.total_tokens || 0);
  saveSession(wid, sid, session);
  const totalTokens = session.tokenUsage;

  emit(onEvent, 'done', { ver, token, url: manifest.url, requirements: requirements.length, usage, modelMs, totalTokens });
  return {
    ver,
    token,
    url: manifest.url,
    manifest,
    validation,
    specPath: path.join(sessionPath(wid, sid), 'versions', ver, 'playwright.spec.js'),
  };
}

/* ------------------------------ 版本 diff ------------------------------ */

function lcsDiff(a, b) {
  const A = a.split('\n');
  const B = b.split('\n');
  if (A.length * B.length > 4_000_000) {
    return [
      { t: '-', s: `旧版本 ${A.length} 行` },
      { t: '+', s: `新版本 ${B.length} 行（差异过大，已省略逐行对比）` },
    ];
  }
  const dp = Array.from({ length: A.length + 1 }, () => new Array(B.length + 1).fill(0));
  for (let i = A.length - 1; i >= 0; i -= 1) {
    for (let j = B.length - 1; j >= 0; j -= 1) {
      dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const ops = [];
  let i = 0;
  let j = 0;
  while (i < A.length && j < B.length) {
    if (A[i] === B[j]) {
      ops.push({ t: '=', s: A[i] });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      ops.push({ t: '-', s: A[i] });
      i += 1;
    } else {
      ops.push({ t: '+', s: B[j] });
      j += 1;
    }
  }
  while (i < A.length) ops.push({ t: '-', s: A[i++] });
  while (j < B.length) ops.push({ t: '+', s: B[j++] });
  return ops;
}

export function diffVersions(wid, sid, a, b) {
  const va = getVersion(wid, sid, a);
  const vb = getVersion(wid, sid, b);
  const ops = lcsDiff(va.html, vb.html);

  const ctx = 2;
  const keep = new Set();
  ops.forEach((op, idx) => {
    if (op.t !== '=') {
      for (let k = Math.max(0, idx - ctx); k <= Math.min(ops.length - 1, idx + ctx); k += 1) keep.add(k);
    }
  });
  const hunks = [];
  let last = -2;
  ops.forEach((op, idx) => {
    if (!keep.has(idx)) return;
    if (idx - last > ctx * 2 + 1) hunks.push({ gap: true, at: idx });
    hunks.push({ ...op, at: idx });
    last = idx;
  });

  const added = ops.filter((o) => o.t === '+').length;
  const removed = ops.filter((o) => o.t === '-').length;

  const reqA = new Map((va.manifest.requirements || []).map((r) => [r.id, r]));
  const reqB = new Map((vb.manifest.requirements || []).map((r) => [r.id, r]));
  const addedReqs = [...reqB.keys()].filter((k) => !reqA.has(k)).map((k) => reqB.get(k));
  const removedReqs = [...reqA.keys()].filter((k) => !reqB.has(k)).map((k) => reqA.get(k));
  const changedReqs = [...reqA.keys()]
    .filter((k) => reqB.has(k))
    .filter((k) => JSON.stringify(reqA.get(k)) !== JSON.stringify(reqB.get(k)))
    .map((k) => ({ before: reqA.get(k), after: reqB.get(k) }));

  return {
    html: { addedLines: added, removedLines: removed, hunks },
    requirements: {
      added: addedReqs.map((r) => r.id),
      removed: removedReqs.map((r) => r.id),
      changed: changedReqs.map((c) => c.after.id),
      totalA: reqA.size,
      totalB: reqB.size,
    },
  };
}

/* ------------------------------ 导出 ------------------------------ */

export function exportVersion(wid, sid, ver) {
  const session = getSession(wid, sid);
  const v = getVersion(wid, sid, ver);
  const out = ensureDir(path.join(sessionPath(wid, sid), 'exports', `${ver}-${Date.now().toString(36)}`));
  fs.writeFileSync(path.join(out, 'index.html'), v.html);
  fs.writeFileSync(path.join(out, 'requirements.md'), v.requirementsMd);
  fs.writeFileSync(path.join(out, 'playwright.spec.js'), v.spec);
  fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(v.manifest, null, 2));
  fs.writeFileSync(
    path.join(out, 'README.md'),
    `# ${v.manifest.title}\n\n- 交付版本：${ver}（${v.manifest.createdAt}）\n- 项目：${session.name}\n- 演示地址：${v.manifest.url}\n\n## 内容\n- \`index.html\` 原型页面（单文件，可直接打开）\n- \`requirements.md\` 需求确认单\n- \`playwright.spec.js\` 自动化走查脚本（\`npx playwright test\`）\n- \`manifest.json\` 元数据（模型、校验结果、视图清单）\n`
  );
  return out;
}

export { listVersions, dirs };
