#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { dirs, createSession, createWorkspace, init, listSessions, listVersions, listWorkspaces, getSession } from '../src/store.mjs';
import { diffVersions, exportVersion, generateVersion, validatePrototype } from '../src/core.mjs';

init();

const CUR = path.join(dirs.root, 'current.json');
const readCur = () => (fs.existsSync(CUR) ? JSON.parse(fs.readFileSync(CUR, 'utf8')) : {});
const writeCur = (o) => fs.writeFileSync(CUR, JSON.stringify(o, null, 2));

const argv = process.argv.slice(2);
const cmd = argv[0];
const flags = {};
const pos = [];
for (let i = 1; i < argv.length; i += 1) {
  if (argv[i].startsWith('--')) {
    const k = argv[i].slice(2);
    const nx = argv[i + 1];
    if (nx && !nx.startsWith('--')) {
      flags[k] = nx;
      i += 1;
    } else flags[k] = true;
  } else pos.push(argv[i]);
}

function currentTarget() {
  const c = readCur();
  if (flags.wid && flags.sid) return { wid: flags.wid, sid: flags.sid };
  if (!c.wid || !c.sid) fail('还没有会话，先执行：predemo new <客户名>');
  return { wid: c.wid, sid: c.sid };
}

function fail(msg) {
  console.error(`✗ ${msg}`);
  process.exit(1);
}

async function main() {
  if (cmd === 'new') {
    const name = pos[0] || '演示客户';
    const ws = createWorkspace({ name, customer: flags.customer || '' });
    const s = createSession(ws.id, { name: flags.session || `${name} 演示`, customer: flags.customer || '', goal: flags.goal || '' });
    writeCur({ wid: ws.id, sid: s.id });
    console.log(`✓ workspace ${ws.id}  session ${s.id}`);
    console.log(`  下一步：predemo say "客户想做薪酬核算和考勤审批"`);
    return;
  }

  if (cmd === 'say') {
    const text = pos.join(' ').trim();
    if (!text) fail('用法：predemo say "本轮需求原话"');
    const { wid, sid } = currentTarget();
    const t0 = Date.now();
    const r = await generateVersion({
      wid,
      sid,
      text,
      provider: flags.provider,
      onEvent: (e) => {
        if (e.stage !== 'model') process.stdout.write(`  · ${e.stage}${e.ver ? ' ' + e.ver : ''}\n`);
      },
    });
    console.log(`✓ ${r.ver}  ${r.manifest.requirements.length} 条需求 / ${r.manifest.views.length} 视图  ${((Date.now() - t0) / 1000).toFixed(1)}s`);
    console.log(`  演示地址：${r.url}`);
    console.log(`  Playwright：${r.specPath}`);
    const bad = r.validation.checks.filter((c) => !c.ok);
    console.log(bad.length ? `  ⚠ 校验未通过：${bad.map((b) => b.name).join('、')}` : `  校验：${r.validation.checks.length} 项全通过`);
    return;
  }

  if (cmd === 'list') {
    for (const w of listWorkspaces()) {
      console.log(`▸ ${w.name} (${w.id})`);
      for (const s of listSessions(w.id)) {
        const vs = listVersions(w.id, s.id);
        console.log(`   - ${s.name} (${s.id})  ${vs.length} 版本${s.current ? `  当前 ${s.current.ver} → ${s.current.url}` : ''}`);
      }
    }
    return;
  }

  if (cmd === 'diff') {
    const { wid, sid } = currentTarget();
    const a = pos[0];
    const b = pos[1] || readCur().lastVer;
    if (!a || !b) fail('用法：predemo diff v001 v002');
    const d = diffVersions(wid, sid, a, b);
    console.log(`HTML: +${d.html.addedLines} / -${d.html.removedLines} 行`);
    console.log(`需求: 新增 ${d.requirements.added.length} / 删除 ${d.requirements.removed.length} / 改动 ${d.requirements.changed.length}（${d.requirements.totalA} → ${d.requirements.totalB}）`);
    d.html.hunks.slice(0, 60).forEach((h) => (h.gap ? console.log('  ⋯') : console.log(`  ${h.t} ${h.s}`)));
    return;
  }

  if (cmd === 'export') {
    const { wid, sid } = currentTarget();
    const ver = pos[0];
    if (!ver) fail('用法：predemo export v001');
    const dir = exportVersion(wid, sid, ver);
    console.log(`✓ 导出到 ${dir}`);
    return;
  }

  if (cmd === 'check') {
    const { wid, sid } = currentTarget();
    const ver = pos[0];
    if (!ver) fail('用法：predemo check v001');
    const s = getSession(wid, sid);
    const dir = path.join(dirs.workspaces, wid, 'sessions', sid, 'versions', ver);
    const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
    const man = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
    const r = validatePrototype({ html, requirements: man.requirements });
    r.checks.forEach((c) => console.log(`${c.ok ? '✓' : '✗'} ${c.name}  ${c.detail}`));
    console.log(r.ok ? '全部通过' : `未通过：${r.failed.join('、')}`);
    return;
  }

  if (cmd === 'serve') {
    await import('../src/server.mjs');
    return;
  }

  console.log(`predemo 0.1  —  售前 Demo 生成平台 CLI

  predemo new <客户名> [--customer 全称]     新建 workspace + 会话
  predemo say "本轮需求原话" [--provider mock] 生成一个新版本
  predemo list                               列出 workspace / 会话 / 版本
  predemo diff v001 v002                     版本对比
  predemo export v001                        导出源码 + 需求单 + Playwright
  predemo check v001                         单独复跑校验
  predemo serve                              起 Web 控制台（默认 127.0.0.1:8787）

环境变量：
  PREDEMO_PROVIDER  auto|mock|ark|cli  （auto=有 ARK_API_KEY 走 ark，有 PREDEMO_CLI_CMD 走 cli，否则 mock）
  ARK_API_KEY / ARK_MODEL / ARK_BASE   方舟 HTTP 通道
  PREDEMO_CLI_CMD                      CLI 通道，如 "arkcli chat --model ep-xxx"
  PREDEMO_DATA / PORT / HOST / PREDEMO_PUBLIC_BASE`);
}

main().catch((e) => fail(e.message));
