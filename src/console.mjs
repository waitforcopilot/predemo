import { listSessions, listVersions, listWorkspaces, getWorkspace } from './store.mjs';

/* 控制台 UI：首页（项目列表）+ 工作台（会话 / 对话 / 版本预览） */

const CSS = `
*{box-sizing:border-box}
body{margin:0;font:14px/1.55 -apple-system,"PingFang SC","Helvetica Neue",Arial,sans-serif;color:#0f172a;background:#f1f5f9}
a{color:#1d4ed8;text-decoration:none}
button{font:inherit;cursor:pointer;border:none;border-radius:8px}
.wrap{max-width:1180px;margin:0 auto;padding:28px 20px 60px}
h1{font-size:22px;margin:0}
.muted{color:#64748b}
.card{background:#fff;border-radius:14px;box-shadow:0 1px 3px rgba(15,23,42,.08);padding:18px}
.row{display:flex;align-items:center;gap:10px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:14px}
.primary{background:#1d4ed8;color:#fff;padding:9px 16px}
.primary:hover{background:#1a45c0}
.ghost{background:#eef2ff;color:#1e40af;padding:7px 12px}
.tag{display:inline-block;font-size:12px;padding:1px 8px;border-radius:999px;background:#f1f5f9;color:#475569}
.top{position:sticky;top:0;z-index:40;background:#0f172a;color:#fff;height:52px;display:flex;align-items:center;gap:14px;padding:0 16px}
.top select{background:#1e293b;color:#e2e8f0;border:1px solid #334155;border-radius:8px;padding:5px 8px;font:inherit}
.top .spacer{flex:1}
.shell{display:grid;grid-template-columns:232px minmax(0,1fr) clamp(300px,30vw,400px);height:calc(100vh - 52px);overflow:hidden}
.shell.lean{grid-template-columns:0 minmax(0,1fr) clamp(300px,30vw,400px)}
.shell.lean .side{display:none}
.shell.lean #toggleSide{background:#1e293b;color:#93c5fd}
.side{background:#fff;border-right:1px solid #e2e8f0;display:flex;flex-direction:column;min-height:0}
.side h3{font-size:12px;letter-spacing:.04em;color:#94a3b8;text-transform:uppercase;margin:14px 14px 6px}
.slist{flex:1;overflow:auto;padding:0 8px}
.sitem{display:block;padding:9px 10px;border-radius:9px;cursor:pointer;margin-bottom:2px;text-decoration:none}
.sitem:hover{background:#f8fafc}
.sitem.on{background:#eff6ff}
.sitem b{display:block;font-weight:600;font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sitem span{display:block;font-size:12px;color:#64748b;margin-top:2px}
.side-foot{padding:10px;border-top:1px solid #e2e8f0}
.side-foot button{width:100%;background:#1d4ed8;color:#fff;padding:9px}
.center{display:flex;flex-direction:column;min-width:0;min-height:0;background:#f1f5f9;overflow:hidden}
.chat{flex:1;overflow-y:auto;overflow-x:hidden;padding:22px 22px 8px}
.msg{max-width:min(760px,100%);margin:0 auto 16px}
.bubble{background:#fff;border-radius:14px 14px 14px 4px;padding:12px 14px;box-shadow:0 1px 2px rgba(15,23,42,.06);white-space:pre-wrap}
.me{display:flex;justify-content:flex-end}
.me .bubble{background:#1d4ed8;color:#fff;border-radius:14px 14px 4px 14px;max-width:min(640px,100%);word-break:break-word}
.sys{font-size:13px;color:#475569}
.sys .verlink{background:#fff;border:1px solid #e2e8f0;border-radius:10px;padding:10px 12px;margin-top:6px;display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.meta{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:12px;color:#94a3b8;margin-top:6px}
.meta button,.meta a{font-size:12px;background:#f1f5f9;color:#334155;padding:3px 9px;border-radius:7px;text-decoration:none}
.ghostbtn{background:#1e293b;color:#cbd5e1;border:1px solid #334155;border-radius:8px;padding:5px 10px;font:inherit;font-size:12px;cursor:pointer}
.empty{text-align:center;color:#94a3b8;padding:60px 0}
.composer{border-top:1px solid #e2e8f0;background:#fff;padding:12px 16px 14px}
.composer .box{max-width:820px;margin:0 auto;border:1px solid #cbd5e1;border-radius:14px;padding:10px 12px;background:#fff;transition:border-color .15s}
.composer .box:focus-within{border-color:#1d4ed8;box-shadow:0 0 0 3px rgba(29,78,216,.1)}
.composer textarea{width:100%;border:none;outline:none;resize:none;font:inherit;min-height:46px;max-height:150px}
.composer .foot{display:flex;align-items:center;gap:10px;margin-top:6px}
.composer .foot .hint{font-size:12px;color:#94a3b8;flex:1}
.composer button{background:#1d4ed8;color:#fff;padding:7px 16px}
.composer button:disabled{background:#94a3b8;cursor:not-allowed}
.right{background:#fff;border-left:1px solid #e2e8f0;display:flex;flex-direction:column;min-height:0;min-width:0;overflow:hidden}
.right .hd{padding:12px 14px;border-bottom:1px solid #e2e8f0;display:flex;align-items:center;gap:8px}
.seg{display:flex;background:#f1f5f9;border-radius:8px;padding:2px}
.seg button{background:transparent;color:#475569;padding:4px 10px;font-size:12px}
.seg button.on{background:#fff;color:#0f172a;box-shadow:0 1px 2px rgba(15,23,42,.12)}
.frame{flex:1;min-height:260px;background:#e2e8f0;position:relative;overflow:hidden}
.frame iframe{width:100%;height:100%;border:none;background:#fff;transform-origin:top left}
.frame.mobile iframe{width:390px;height:100%;margin:0 auto;display:block;box-shadow:0 0 0 1px #cbd5e1;transform:none}
.versions{border-top:1px solid #e2e8f0;flex:0 0 auto;max-height:46%;overflow:auto;padding:8px 10px 14px}
.vrow{padding:8px;border-radius:9px;margin-bottom:4px;border:1px solid transparent}
.vrow:hover{background:#f8fafc}
.vrow.on{border-color:#bfdbfe;background:#eff6ff}
.vrow .t{display:flex;align-items:center;gap:8px;font-weight:600;font-size:13px}
.vrow .d{font-size:12px;color:#64748b;margin:2px 0 6px}
.vrow .acts{display:flex;gap:6px}
.vrow .acts a,.vrow .acts button{font-size:12px;background:#f1f5f9;color:#334155;padding:3px 9px;border-radius:7px}
.toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:#0f172a;color:#fff;padding:9px 16px;border-radius:10px;font-size:13px;opacity:0;transition:.2s;pointer-events:none;z-index:99}
.toast.on{opacity:1}
.err{background:#fef2f2;border:1px solid #fecaca;color:#991b1b;border-radius:10px;padding:10px 12px;font-size:13px;margin:8px 0}
`;

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/* ---------------- 首页：项目（workspace）列表 ---------------- */

export function dashboardPage() {
  const wss = listWorkspaces();
  const cards = wss
    .map((w) => {
      const sessions = listSessions(w.id);
      const sCount = sessions.length;
      const vCount = sessions.reduce((n, s) => n + listVersions(w.id, s.id).length, 0);
      const last = sessions
        .map((s) => ({ s, vs: listVersions(w.id, s.id) }))
        .filter((x) => x.vs.length)
        .sort((a, b) => String(b.vs.at(-1).createdAt).localeCompare(String(a.vs.at(-1).createdAt)))[0];
      const cur = last ? last.vs.at(-1) : null;
      return `<div class="card" style="display:flex;flex-direction:column;gap:10px">
      <div class="row" style="justify-content:space-between"><h3 style="margin:0;font-size:16px">${esc(w.name)}</h3><span class="tag">${sCount} 会话 · ${vCount} 版本</span></div>
      ${w.customer ? `<div class="muted" style="font-size:13px">${esc(w.customer)}</div>` : ''}
      ${cur ? `<a href="${esc(cur.url)}" target="_blank" class="muted" style="font-size:13px">最近产出 ${esc(cur.version)} · ${esc(String(cur.createdAt).slice(0, 16).replace('T', ' '))}</a>` : '<div class="muted" style="font-size:13px">还没有生成过页面</div>'}
      <div class="row"><a class="primary" style="border-radius:8px" href="/w/${esc(w.id)}">进入工作台 →</a></div>
    </div>`;
    })
    .join('');

  return `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>售前 Demo 平台</title><style>${CSS}</style></head>
<body>
<div class="top"><b>售前 Demo 平台</b><span class="muted" style="color:#94a3b8;font-size:13px">对话即生成 · 版本不覆盖</span><span class="spacer"></span>
<button class="ghost" id="newWs">+ 新建项目</button></div>
<div class="wrap">
  <div class="row" style="justify-content:space-between;margin-bottom:16px">
    <h1>项目（workspace）</h1><span class="muted">每个客户一个 workspace，产物与上下文互不干扰</span>
  </div>
  <div class="grid" id="grid">${cards || '<div class="card muted">还没有项目，先点右上角“新建项目”。</div>'}</div>
</div>
<script>
const $=s=>document.querySelector(s);
$('#newWs').onclick=async()=>{
  const name=prompt('项目名（如：客户A · 人力资源系统）'); if(!name) return;
  const customer=prompt('客户名（可选）')||'';
  const r=await fetch('/api/workspaces',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({name,customer})});
  const j=await r.json(); if(j.id) location.href='/w/'+j.id; else alert(j.error||'创建失败');
};
</script></body></html>`;
}

/* ---------------- 工作台 ---------------- */

export function workspacePage(wid, sid) {
  const ws = getWorkspace(wid);
  const wss = listWorkspaces();
  const sessions = listSessions(wid);
  const active = sid ? sessions.find((s) => s.id === sid) : null;

  // 没有会话时，自动给一个"正在新建"的空态；会话由用户点“新建会话”创建
  const sList = sessions
    .map(
      (s) => `<a class="sitem ${active && active.id === s.id ? 'on' : ''}" data-sid="${esc(s.id)}" href="/w/${esc(wid)}/s/${esc(s.id)}">
      <b>${esc(s.name)}</b><span id="cnt-${esc(s.id)}">${listVersions(wid, s.id).length} 个版本${s.current ? ` · ${esc(s.current.ver)}` : ''}</span></a>`,
    )
    .join('');

  const options = wss
    .map((w) => `<option value="/w/${esc(w.id)}" ${w.id === wid ? 'selected' : ''}>${esc(w.name)}</option>`)
    .join('');

  const initial = active ? active : null;
  const payload = {
    wid,
    sid: active ? active.id : null,
    workspace: ws,
    sessions: sessions.map((s) => ({
      id: s.id,
      name: s.name,
      current: s.current,
      turns: (s.turns || []).map((t) => ({ text: t.text, ver: t.ver, url: t.url, summary: t.summary })),
      versions: listVersions(wid, s.id).map((v) => ({
        version: v.version,
        createdAt: v.createdAt,
        requirements: (v.requirements || []).length,
        views: (v.views || []).length,
        url: v.url,
        provider: v.provider,
        usage: v.usage || null,
        reqDelta: v.reqDelta || null,
      })),
    })),
  };

  return `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(ws.name)} · 工作台</title><style>${CSS}</style></head>
<body>
<div class="top">
  <button class="ghostbtn" id="toggleSide" title="折叠/展开左侧会话">≡ 会话</button>
  <b>售前 Demo 平台</b>
  <select id="wsSwitch">${options}</select>
  <span class="muted" style="color:#94a3b8;font-size:12px">切换即换项目，各项目数据隔离</span>
  <span class="spacer"></span>
  <button class="ghost" id="newWs">+ 新建项目</button>
  <a class="ghost" style="border-radius:8px" href="/">项目列表</a>
</div>

<div class="shell">
  <div class="side">
    <h3>会话</h3>
    <div class="slist" id="slist">${sList || '<div class="muted" style="padding:10px;font-size:13px">暂无会话</div>'}</div>
    <div class="side-foot"><button id="newSession">+ 新建会话</button></div>
  </div>

  <div class="center">
    <div class="chat" id="chat"></div>
    <div class="composer">
      <div class="box">
        <textarea id="input" placeholder="描述你要的页面，例如：人力资源系统薪酬管理模块，结合考勤、加班、工时、社保公积金标准…"></textarea>
        <div class="foot">
          <span class="hint">Enter 发送 · Shift+Enter 换行 · 每轮生成新版本，不覆盖旧版本</span>
          <button id="send">发送</button>
        </div>
      </div>
    </div>
  </div>

  <div class="right">
    <div class="hd"><b style="font-size:13px">预览</b><span class="tag" id="curVer">未生成</span><span class="spacer" style="flex:1"></span>
      <div class="seg"><button id="pd" class="on">桌面</button><button id="pm">移动</button></div>
      <a id="openTab" class="ghost" style="font-size:12px;padding:4px 10px" target="_blank" hidden>新窗口</a>
    </div>
    <div class="frame" id="frame"><div class="empty">生成后在这里预览</div></div>
    <div class="versions" id="versions"></div>
  </div>
</div>
<div class="toast" id="toast"></div>
<script>
const DATA=${JSON.stringify(payload)};
const $=s=>document.querySelector(s);
const toast=(t)=>{const el=$('#toast');el.textContent=t;el.classList.add('on');setTimeout(()=>el.classList.remove('on'),1800)};
let S=DATA.sid?DATA.sessions.find(x=>x.id===DATA.sid):null;
let busy=false;let lastSent='';let T0=0;

$('#wsSwitch').onchange=e=>{location.href=e.target.value};
$('#newWs').onclick=async()=>{
  const name=prompt('项目名（如：客户A · 人力资源系统）'); if(!name)return;
  const customer=prompt('客户名（可选）')||'';
  const r=await fetch('/api/workspaces',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({name,customer})});
  const j=await r.json(); if(j.id) location.href='/w/'+j.id; else alert(j.error||'创建失败');
};
$('#newSession').onclick=async()=>{
  const name=prompt('会话名（如：薪酬管理模块）'); if(!name)return;
  const r=await fetch('/api/workspaces/'+DATA.wid+'/sessions',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({name})});
  const j=await r.json(); if(j.id) location.href='/w/'+DATA.wid+'/s/'+j.id; else alert(j.error||'创建失败');
};
$('#pd').onclick=()=>{$('#pd').classList.add('on');$('#pm').classList.remove('on');$('#frame').classList.remove('mobile');refit()};
$('#pm').onclick=()=>{$('#pm').classList.add('on');$('#pd').classList.remove('on');$('#frame').classList.add('mobile');refit()};

function scrollBottom(){const c=$('#chat');c.scrollTop=c.scrollHeight}

function renderChat(){
  const chat=$('#chat');
  if(!S){chat.innerHTML='<div class="empty">左侧新建一个会话，然后在下方描述你要的页面。</div>';renderVersions();return}
  const msgs=S.turns.map(t=>{
    const v=(S.versions||[]).find(x=>x.version===t.ver)||{};
    const url=t.url||v.url||'#';
    const uinfo = (v.usage ? (' · '+fmtTok(v.usage.total_tokens)+' tokens') : '') + deltaText(v.reqDelta);
    return '<div class="msg me"><div class="bubble">'+escapeHtml(t.text)+'</div></div>'+
    '<div class="msg"><div class="sys">已生成 <b>'+t.ver+'</b> · '+escapeHtml(t.summary||'')+uinfo+
    '<div class="verlink"><a href="'+url+'" target="_blank">打开预览</a><span class="muted">短链 '+String(url).split('/').pop()+'</span></div></div></div>';
  }).join('');
  chat.innerHTML=msgs||'<div class="empty">这是第一轮，说说你要什么页面。</div>';
  scrollBottom();
}

function deltaText(d){if(!d)return '';const a=d.added||0,m=d.changed||0,r=d.removed||0;const p=[];if(a)p.push('新增 '+a);if(m)p.push('变更 '+m);if(r)p.push('删除 '+r);return p.length?(' · '+p.join(' / ')):''}
function fmtTok(n){n=Number(n||0);return n>=1000?(n/1000).toFixed(1)+'k':String(n)}
function escapeHtml(s){return String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}

async function refreshVersions(){
  try{
    const r=await fetch('/api/workspaces/'+DATA.wid+'/sessions/'+S.id+'/versions');
    const vs=await r.json();
    if(Array.isArray(vs)){
      S.versions=vs.map(v=>({version:v.version,createdAt:v.createdAt,requirements:(v.requirements||[]).length,views:(v.views||[]).length,url:v.url,provider:v.provider,usage:v.usage||null,reqDelta:v.reqDelta||null}));
      const cnt=document.getElementById('cnt-'+S.id);
      if(cnt)cnt.textContent=S.versions.length+' 个版本 · '+(S.versions.at(-1)||{}).version;
      const cur=document.getElementById('curVer');
      if(cur&&S.versions.length)cur.textContent=S.versions.at(-1).version;
    }
  }catch(e){}
}

function renderVersions(){
  const box=$('#versions');
  if(!S||!S.versions.length){box.innerHTML='<div class="muted" style="font-size:12px;padding:6px">暂无版本</div>';return}
  box.innerHTML='<div class="muted" style="font-size:11px;letter-spacing:.04em;padding:4px 2px 6px">版本（新→旧）</div>'+
    [...S.versions].reverse().map((v,i,a)=>{
      const prev=a[i+1];
      return '<div class="vrow '+(i===0?'on':'')+'" data-v="'+v.version+'"><div class="t">'+v.version+
      ' <span class="tag">'+v.views+' 视图 / '+v.requirements+' 需求</span></div>'+
      '<div class="d">'+String(v.createdAt).slice(0,16).replace('T',' ')+' · '+v.provider+(v.usage?(' · '+fmtTok(v.usage.total_tokens)+' tok'):'')+deltaText(v.reqDelta)+'</div>'+
      '<div class="acts"><a href="'+v.url+'" target="_blank">预览</a>'+
      (prev?'<button data-diff="'+v.version+'" data-a="'+prev.version+'">与 '+prev.version+' 对比</button>':'')+
      '<button data-export="'+v.version+'">导出源码</button></div></div>';
    }).join('');
  box.querySelectorAll('[data-diff]').forEach(b=>b.onclick=async()=>{
    const r=await fetch('/api/workspaces/'+DATA.wid+'/sessions/'+S.id+'/diff?a='+b.dataset.a+'&b='+b.dataset.diff);
    const j=await r.json();
    if(j.error){toast(j.error);return}
    const text=(j.lines||[]).map(l=>(l.t==='+'?'+ ':l.t==='-'?'- ':'  ')+l.s).join('\\n');
    const w=window.open('','_blank');w.document.write('<title>diff '+b.dataset.a+' → '+b.dataset.diff+'</title><pre style="font:12px/1.5 ui-monospace,monospace;padding:16px;white-space:pre-wrap">'+escapeHtml(text||'(无差异)')+'</pre>');
  });
  box.querySelectorAll('[data-export]').forEach(b=>b.onclick=async()=>{
    const r=await fetch('/api/workspaces/'+DATA.wid+'/sessions/'+S.id+'/export',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({ver:b.dataset.export})});
    const j=await r.json(); toast(j.dir?('已导出：'+j.dir):(j.error||'导出失败'));
  });
}

let curFrame={url:null,ver:null};
function showFrame(url,ver){
  curFrame={url:url,ver:ver};
  $('#curVer').textContent=ver;
  const f=$('#frame');
  if(f.classList.contains('mobile')){
    f.innerHTML='<iframe src="'+url+'" sandbox="allow-scripts allow-same-origin"></iframe>';
  }else{
    // 桌面版按 1280 宽度渲染后整体缩放，避免窄面板把桌面布局挤坏
    const W=1280, avail=f.clientWidth-2, scale=avail/W, H=Math.max(f.clientHeight,300);
    f.innerHTML='<div id="cv" style="width:'+avail+'px;height:'+H+'px;overflow:hidden">'+
      '<iframe src="'+url+'" sandbox="allow-scripts allow-same-origin" style="width:'+W+'px;height:'+(H/scale).toFixed(0)+'px;transform:scale('+scale.toFixed(3)+');transform-origin:top left;border:none;background:#fff"></iframe></div>';
  }
  const o=$('#openTab'); o.href=url; o.hidden=false;
}
function refit(){
  if(curFrame.url && !$('#frame').classList.contains('mobile')) showFrame(curFrame.url,curFrame.ver);
}
window.addEventListener('resize',()=>{clearTimeout(window.__rz);window.__rz=setTimeout(refit,150)});

$('#send').onclick=()=>send();
$('#input').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();send()}});

async function send(){
  if(busy)return;
  const text=$('#input').value.trim();
  if(!text){toast('先写点需求');return}
  if(!S){const r=await fetch('/api/workspaces/'+DATA.wid+'/sessions',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({name:text.slice(0,20)})});
    const j=await r.json();
    if(!j.id){toast(j.error||'创建会话失败');return}
    location.href='/w/'+DATA.wid+'/s/'+j.id; return;}
  lastSent=text;
  T0=Date.now();
  busy=true;$('#send').disabled=true;$('#send').textContent='生成中…';
  const chat=$('#chat');
  chat.insertAdjacentHTML('beforeend','<div class="msg me"><div class="bubble">'+escapeHtml(text)+'</div></div>');
  chat.insertAdjacentHTML('beforeend','<div class="msg" id="prog"><div class="sys">正在生成… <span class="muted" id="progText">准备上下文</span></div></div>');
  scrollBottom();
  $('#input').value='';
  try{
    const res=await fetch('/api/workspaces/'+DATA.wid+'/sessions/'+S.id+'/messages?stream=1',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({text})});
    const reader=res.body.getReader();const dec=new TextDecoder();let buf='';
    while(true){
      const {done,value}=await reader.read(); if(done)break;
      buf+=dec.decode(value,{stream:true});
      let idx;
      while((idx=buf.indexOf('\\n\\n'))>=0){
        const raw=buf.slice(0,idx);buf=buf.slice(idx+2);
        const ev=/^event: (.+)$/m.exec(raw);const dt=/^data: (.+)$/m.exec(raw);
        if(!ev||!dt)continue;
        const stage=ev[1]; let data={}; try{data=JSON.parse(dt[1])}catch{}
        const stages={context:'读取上下文',model:'调用模型（真模型约需 1-5 分钟）',repair:'校验未过，自动修正重试',validate:'校验原型',write:'写入版本'};
        const t=$('#progText'); if(t&&stages[stage])t.textContent=stages[stage]+' · '+Math.round((Date.now()-T0)/1000)+'s';
        if(stage==='model-done'&&data.ms&&t)t.textContent='模型返回 '+(data.ms/1000).toFixed(1)+'s';
        if(stage==='repair'){const t=$('#progText');if(t)t.textContent='校验未过（'+((data.failed||[]).join('、'))+'），正在自动修正…'}
        if(stage==='final'){onDone(data)}
        if(stage==='error'){onError(data)}
      }
    }
  }catch(e){onError({message:e.message})}
  busy=false;$('#send').disabled=false;$('#send').textContent='发送';
}

async function onDone(d){
  const p=$('#prog'); if(p)p.remove();
  const chat=$('#chat');
  const empty=chat.querySelector('.empty'); if(empty)empty.remove();
  chat.insertAdjacentHTML('beforeend','<div class="msg"><div class="sys">已生成 <b>'+d.ver+'</b> · '+d.requirements+' 条需求'+
    '<div class="verlink"><a href="'+(d.url||'#')+'" target="_blank">打开预览</a><span class="muted">短链 '+String(d.url||'').split('/').pop()+'</span></div></div></div>');
  scrollBottom();
  S.turns.push({text:lastSent,ver:d.ver,url:d.url,summary:d.requirements+' 条需求'});
  await refreshVersions();
  renderVersions();
  showFrame(d.url,d.ver);
  toast('已生成 '+d.ver);
}

function onError(d){
  const p=$('#prog'); if(p)p.remove();
  const failed=d.validation&&d.validation.failed?('未通过：'+d.validation.failed.join('、')):'';
  $('#chat').insertAdjacentHTML('beforeend','<div class="err">生成失败：'+escapeHtml(d.message||'未知错误')+(failed?'<br>'+escapeHtml(failed):'')+'</div>');
  scrollBottom();
}

if(S){renderChat();renderVersions();const last=S.versions.at(-1);if(last)showFrame(last.url,last.version)}else{renderChat();renderVersions()}
</script></body></html>`;
}
