#!/usr/bin/env node
/**
 * 端到端验证：不依赖任何模型服务，用 mock provider 跑通整条链路。
 * node test/e2e.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'predemo-e2e-'));
const PORT = 18000 + Math.floor(Math.random() * 900);
const BASE = `http://127.0.0.1:${PORT}`;

const log = (...a) => console.log('  ', ...a);
const ok = (t) => console.log(`✓ ${t}`);

async function waitHealth(tries = 60) {
  for (let i = 0; i < tries; i += 1) {
    try {
      const r = await fetch(`${BASE}/healthz`);
      if (r.ok) return (await r.json());
    } catch {
      /* retry */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('server 未起来');
}

async function json(url, opts = {}) {
  const res = await fetch(url, opts);
  const body = await res.json();
  if (!res.ok) throw new Error(`${url} → ${res.status} ${JSON.stringify(body)}`);
  return body;
}

const server = spawn(process.execPath, [path.join(ROOT, 'src', 'server.mjs')], {
  env: { ...process.env, PORT: String(PORT), PREDEMO_DATA: DATA, PREDEMO_PROVIDER: 'mock' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
server.stderr.on('data', (d) => console.error('[server]', String(d).trim()));

const cleanup = () => {
  server.kill('SIGKILL');
  fs.rmSync(DATA, { recursive: true, force: true });
};

try {
  const health = await waitHealth();
  ok(`server 起来 ${BASE} provider=${health.provider}`);

  /* 1. workspace + session */
  const ws = await json(`${BASE}/api/workspaces`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: '某集团', customer: '某集团人力资源部' }),
  });
  assert.match(ws.id, /^w/);
  const sess = await json(`${BASE}/api/workspaces/${ws.id}/sessions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: '薪酬管理系统演示', goal: '现场演示 + 需求确认' }),
  });
  ok(`workspace ${ws.id} / session ${sess.id}`);

  /* 2. 第 1 轮（普通 JSON 响应） */
  const t0 = Date.now();
  const v1 = await json(`${BASE}/api/workspaces/${ws.id}/sessions/${sess.id}/messages`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text: '客户需要：员工档案、薪酬核算、考勤审批，还要看月度报表。' }),
  });
  assert.equal(v1.ver, 'v001');
  assert.ok(v1.url.includes('/d/'), 'URL 应是短链');
  assert.ok(v1.requirements >= 40, `需求条目应 ≥40，实际 ${v1.requirements}`);
  assert.ok(v1.views >= 8, `视图应 ≥8，实际 ${v1.views}`);
  ok(`v001 生成：${v1.requirements} 条需求 / ${v1.views} 视图 / ${((Date.now() - t0) / 1000).toFixed(2)}s  → ${v1.url}`);

  /* 3. 短链可访问 + CSP */
  const pageRes = await fetch(v1.url);
  assert.equal(pageRes.status, 200);
  const html = await pageRes.text();
  assert.match(html, /<!DOCTYPE html>/i);
  const csp = pageRes.headers.get('content-security-policy') || '';
  assert.ok(csp.includes("default-src 'none'"), 'CSP 应限制外链');
  assert.ok((html.match(/class="nav-item/g) || []).length >= 8, '应有 8 个左侧导航项');
  assert.ok(/href="#[a-z0-9-]+"/.test(html), '应有 hash 直达');
  ok(`/d/{token} 返回 200，${html.length} 字节，CSP 生效`);

  /* 4. SSE 第 2 轮（追加需求） */
  const sseEvents = [];
  await new Promise((resolve, reject) => {
    const ac = new AbortController();
    fetch(`${BASE}/api/workspaces/${ws.id}/sessions/${sess.id}/messages`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: '再加一块：合同到期提醒，以及多角色权限（HR/财务/主管）。', stream: true }),
      signal: ac.signal,
    })
      .then(async (res) => {
        assert.equal(res.status, 200);
        const reader = res.body.getReader();
        const dec = new TextDecoder();
        let buf = '';
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          const parts = buf.split('\n\n');
          buf = parts.pop();
          for (const p of parts) {
            const ev = p.match(/event: (\w+)\ndata: (.+)/s);
            if (ev) sseEvents.push({ stage: ev[1], data: JSON.parse(ev[2]) });
          }
        }
        resolve();
      })
      .catch(reject);
  });
  const stages = sseEvents.map((e) => e.stage);
  for (const s of ['context', 'model', 'validate', 'write', 'done', 'final']) {
    assert.ok(stages.includes(s), `SSE 应包含 ${s}，实际 ${stages.join(',')}`);
  }
  const final = sseEvents.find((e) => e.stage === 'final').data;
  assert.equal(final.ver, 'v002');
  ok(`SSE 流式：${stages.join(' → ')}`);

  /* 5. 第 3 轮 */
  const v3 = await json(`${BASE}/api/workspaces/${ws.id}/sessions/${sess.id}/messages`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text: '最后补招聘跟踪的候选人看板，并把待决策口径整理出来走确认。', provider: 'mock' }),
  });
  assert.equal(v3.ver, 'v003');
  ok(`v003 生成成功，短链 ${v3.url}`);

  /* 6. 历史版本未被覆盖 */
  const versions = await json(`${BASE}/api/workspaces/${ws.id}/sessions/${sess.id}/versions`);
  assert.deepEqual(versions.map((v) => v.version), ['v001', 'v002', 'v003']);
  ok('三个版本共存，未覆盖');

  /* 7. diff */
  const diff = await json(`${BASE}/api/workspaces/${ws.id}/sessions/${sess.id}/diff?a=v001&b=v003`);
  assert.ok(diff.html.addedLines > 0, '应有新增行');
  assert.ok(diff.requirements.totalB >= diff.requirements.totalA);
  ok(`diff v001→v003：HTML +${diff.html.addedLines}/-${diff.html.removedLines} 行，需求 ${diff.requirements.totalA}→${diff.requirements.totalB}（新增 ${diff.requirements.added.length}）`);

  /* 8. 导出 */
  const exp = await json(`${BASE}/api/workspaces/${ws.id}/sessions/${sess.id}/export`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ver: 'v003' }),
  });
  const files = fs.readdirSync(exp.dir);
  for (const f of ['index.html', 'requirements.md', 'playwright.spec.js', 'manifest.json', 'README.md']) {
    assert.ok(files.includes(f), `导出应含 ${f}`);
  }
  const reqMd = fs.readFileSync(path.join(exp.dir, 'requirements.md'), 'utf8');
  assert.match(reqMd, /## 功能需求/);
  assert.match(reqMd, /## 数据源需求/);
  assert.match(reqMd, /待客户确认口径/);
  ok(`导出 ${exp.dir}（${files.length} 个文件）`);

  /* 9. Playwright 脚本结构 */
  const spec = fs.readFileSync(path.join(exp.dir, 'playwright.spec.js'), 'utf8');
  assert.match(spec, /@playwright\/test/);
  assert.match(spec, /nav-item/);
  assert.match(spec, /screenshot/);
  assert.ok((spec.match(/test\(/g) || []).length >= 3, 'spec 至少 3 个 test');
  ok(`Playwright spec 生成（${(spec.match(/test\(/g) || []).length} 个用例，${fs.statSync(path.join(exp.dir, 'playwright.spec.js')).size} 字节）`);

  /* 10. 校验器能识别坏输入 */
  const { validatePrototype } = await import(path.join(ROOT, 'src', 'core.mjs').replace(/\\/g, '/'));
  const bad = validatePrototype({ html: '<html><body>hi</body></html>', requirements: [] });
  assert.equal(bad.ok, false);
  assert.ok(bad.failed.length >= 3);
  ok(`校验器拒绝残缺原型（失败项 ${bad.failed.length}: ${bad.failed.join('、')})`);

  /* 11. 路径穿越防护 */
  const evil = await fetch(`${BASE}/d/..%2f..%2fetc%2fpasswd`);
  assert.equal(evil.status, 404);
  const evil2 = await fetch(`${BASE}/api/workspaces/..%2F..%2Fetc/sessions`);
  assert.ok([400, 404].includes(evil2.status));
  ok('非法 token / 非法 workspaceId 被拒绝');

  console.log('\n全部通过 ✅  数据目录：' + DATA + '（测试结束自动清理）');
  cleanup();
  process.exit(0);
} catch (e) {
  console.error('\n✗ 失败：', e.message);
  log('数据目录保留用于排查：' + DATA);
  server.kill('SIGKILL');
  process.exit(1);
}
