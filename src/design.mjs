/**
 * 设计系统渲染器：模型不再直接吐整页 HTML，只输出「视图规格 spec」，
 * 由这里统一渲染成可演示页面 —— 保证不同模型产出的页面质量下限一致。
 *
 * spec 结构：
 * {
 *   title, subtitle,
 *   views: [{ id, name, icon, sections: [section...] }],
 *   requirements: [{ id, module, type, title, desc, priority, source?, fields?, caliber?, freq?, availability? }]
 * }
 * section: { type: 'kpi'|'table'|'bars'|'donut'|'timeline'|'list'|'note'|'split', title?, ... }
 */

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const cell = (c) => {
  if (Array.isArray(c)) c = c[0];
  if (c && typeof c === 'object') {
    const tone = c.tone ? ` t-${esc(c.tone)}` : '';
    return `<td class="${c.num ? 'num' : ''}${tone}">${esc(c.text)}</td>`;
  }
  return `<td class="${typeof c === 'number' ? 'num' : ''}">${esc(c)}</td>`;
};

function kpi(items) {
  return `<div class="kpis">${items
    .map(
      (k) => `<div class="kpi"><span class="kpi-label">${esc(k.label)}</span>
      <strong>${esc(k.value)}${k.unit ? `<em>${esc(k.unit)}</em>` : ''}</strong>
      ${k.delta ? `<span class="kpi-delta ${k.delta.startsWith('-') ? 'down' : 'up'}">${esc(k.delta)}</span>` : ''}
      ${k.hint ? `<span class="kpi-hint">${esc(k.hint)}</span>` : ''}</div>`
    )
    .join('')}</div>`;
}

function table(sec) {
  const head = (sec.columns || []).map((c) => `<th>${esc(c)}</th>`).join('');
  const body = (sec.rows || [])
    .map((r) => `<tr>${(r || []).map(cell).join('')}</tr>`)
    .join('');
  return `<div class="tbl-wrap"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>
  ${sec.note ? `<p class="sec-note">${esc(sec.note)}</p>` : ''}`;
}

function bars(sec) {
  const vals = (sec.series || []).map((d) => Number(d.value) || 0);
  const max = Math.max(...vals, 1);
  const min = Math.min(...vals.filter((v) => v > 0), max);
  // 以最小值为基线做相对缩放，避免差距小的序列看起来一样长
  const base = min > 4 ? min * 0.9 : 0;
  const span = Math.max(max - base, 1);
  return `<div class="bars">${(sec.series || [])
    .map(
      (d) => `<div class="bar-row"><span class="bar-label">${esc(d.label)}</span>
      <div class="bar-track"><i style="width:${Math.max(8, Math.round((((Number(d.value) || 0) - base) / span) * 100))}%"></i></div>
      <span class="bar-val">${esc(d.display ?? d.value)}${esc(sec.unit || '')}</span></div>`
    )
    .join('')}</div>
  ${sec.note ? `<p class="sec-note">${esc(sec.note)}</p>` : ''}`;
}

function donut(sec) {
  const items = sec.items || [];
  const total = items.reduce((a, b) => a + (Number(b.value) || 0), 0) || 1;
  let acc = 0;
  const stops = items
    .map((it, i) => {
      const from = (acc / total) * 100;
      acc += Number(it.value) || 0;
      const to = (acc / total) * 100;
      return `${['#4f46e5', '#0ea5e9', '#14b8a6', '#f59e0b', '#ef4444', '#8b5cf6'][i % 6]} ${from}% ${to}%`;
    })
    .join(',');
  return `<div class="donut-wrap">
    <div class="donut" style="background:conic-gradient(${stops})"><span>${esc(sec.center || '合计')}<b>${esc(sec.centerValue || '')}</b></span></div>
    <ul class="legend">${items
      .map(
        (it, i) =>
          `<li><i style="background:${['#4f46e5', '#0ea5e9', '#14b8a6', '#f59e0b', '#ef4444', '#8b5cf6'][i % 6]}"></i>${esc(it.label)}<b>${Math.round(((Number(it.value) || 0) / total) * 100)}%</b></li>`
      )
      .join('')}</ul></div>
  ${sec.note ? `<p class="sec-note">${esc(sec.note)}</p>` : ''}`;
}

function timeline(sec) {
  return `<ol class="timeline">${(sec.steps || [])
    .map((s) => `<li><span class="dot"></span><div><b>${esc(s.title)}</b><p>${esc(s.desc || '')}</p></div></li>`)
    .join('')}</ol>`;
}

function list(sec) {
  return `<ul class="cards">${(sec.items || [])
    .map(
      (it) => `<li><div class="card-head"><b>${esc(it.title)}</b>${it.tag ? `<span class="tag">${esc(it.tag)}</span>` : ''}</div>
      <p>${esc(it.desc || '')}</p>${it.meta ? `<span class="card-meta">${esc(it.meta)}</span>` : ''}</li>`
    )
    .join('')}</ul>`;
}

const split = (sec) =>
  `<div class="split">${(sec.sections || []).map((s) => `<div>${section(s)}</div>`).join('')}</div>`;

function section(sec) {
  const body =
    sec.type === 'kpi'
      ? kpi(sec.items || [])
      : sec.type === 'table'
        ? table(sec)
        : sec.type === 'bars'
          ? bars(sec)
          : sec.type === 'donut'
            ? donut(sec)
            : sec.type === 'timeline'
              ? timeline(sec)
              : sec.type === 'list'
                ? list(sec)
                : sec.type === 'split'
                  ? split(sec)
                  : `<p>${esc(sec.text || '')}</p>`;
  if (sec.type === 'kpi') return `<div class="card">${sec.title ? `<h3>${esc(sec.title)}</h3>` : ''}${body}</div>`;
  return `<div class="card${sec.type === 'note' ? ' muted' : ''}">${sec.title ? `<h3>${esc(sec.title)}</h3>` : ''}${body}</div>`;
}

const NAV = (views) =>
  views
    .map(
      (v, i) =>
        `<a class="nav-item${i === 0 ? ' active' : ''}" href="#${esc(v.id)}" data-target="${esc(v.id)}"><span class="ico">${esc(v.icon || '•')}</span><span>${esc(v.name)}</span></a>`
    )
    .join('');

const VIEWS = (views) =>
  views
    .map(
      (v, i) => `<section class="view${i === 0 ? ' active' : ''}" id="${esc(v.id)}">
      <h2 class="view-title">${esc(v.icon || '')} ${esc(v.name)}${v.hint ? `<span class="view-hint">${esc(v.hint)}</span>` : ''}</h2>
      ${(v.sections || []).map(section).join('')}
    </section>`
    )
    .join('');

export function renderPage({ spec, meta = {} }) {
  const views = spec.views || [];
  const reqs = spec.requirements || [];
  const total = reqs.length;
  const p0 = reqs.filter((r) => r.priority === 'P0').length;
  const title = spec.title || meta.title || '产品原型';

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<style>
  :root{--bg:#f5f6fa;--ink:#111827;--muted:#6b7280;--line:#e8ebf2;--card:#fff;--accent:#4f46e5;--accent-soft:#eef2ff}
  *{box-sizing:border-box}
  html,body{margin:0}
  body{background:var(--bg);color:var(--ink);font:14px/1.65 -apple-system,BlinkMacSystemFont,"PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif;-webkit-font-smoothing:antialiased}
  a{color:inherit;text-decoration:none}
  .shell{display:flex;min-height:100vh}
  .side{width:224px;flex:0 0 224px;background:#0f172a;color:#cbd5e1;padding:20px 14px;position:sticky;top:0;height:100vh;overflow:auto}
  .brand{font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:#64748b;margin:0 6px 16px}
  .nav-item{display:flex;gap:9px;align-items:center;padding:9px 12px;border-radius:9px;font-size:13px;color:#cbd5e1;margin-bottom:2px}
  .nav-item .ico{width:18px;text-align:center;opacity:.9}
  .nav-item:hover{background:#1e293b;color:#f1f5f9}
  .nav-item.active{background:#312e81;color:#fff;font-weight:600}
  .main{flex:1;min-width:0;padding:26px 30px 90px}
  .top{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;margin-bottom:20px}
  .top h1{font-size:22px;margin:0 0 4px;letter-spacing:-.01em}
  .top p{margin:0;color:var(--muted);font-size:13px}
  .chips{display:flex;gap:8px;flex-wrap:wrap}
  .chip{background:#fff;border:1px solid var(--line);border-radius:999px;padding:4px 11px;font-size:12px;color:var(--muted)}
  .chip b{color:var(--ink)}
  .chip.p0{background:#fef2f2;border-color:#fecaca;color:#b91c1c}
  .view{display:none}
  .view.active{display:block;animation:fade .18s ease}
  @keyframes fade{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}
  .view-title{font-size:17px;margin:0 0 14px;display:flex;align-items:baseline;gap:10px}
  .view-hint{font-size:12px;color:var(--muted);font-weight:400}
  .card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:18px 20px;margin-bottom:14px;box-shadow:0 1px 2px rgba(15,23,42,.04)}
  .card h3{font-size:13px;color:#475569;margin:0 0 12px;font-weight:600;letter-spacing:.02em}
  .card.muted{background:#fffbeb;border-color:#fde68a;color:#92400e}
  .kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px}
  .kpi{display:flex;flex-direction:column;gap:2px;padding:12px 14px;border-radius:11px;background:#f8fafc;border:1px solid #eef2f7}
  .kpi-label{font-size:12px;color:var(--muted)}
  .kpi strong{font-size:20px;letter-spacing:-.02em}
  .kpi strong em{font-size:12px;font-style:normal;color:var(--muted);margin-left:2px}
  .kpi-delta{font-size:11px}
  .kpi-delta.up{color:#047857}.kpi-delta.down{color:#b91c1c}
  .kpi-hint{font-size:11px;color:#94a3b8}
  .tbl-wrap{overflow:auto;border:1px solid #f1f5f9;border-radius:10px}
  table{width:100%;border-collapse:collapse;font-size:13px;min-width:480px}
  th,td{text-align:left;padding:9px 12px;border-bottom:1px solid #f1f5f9;white-space:nowrap}
  th{background:#f8fafc;color:#475569;font-weight:600;position:sticky;top:0}
  td.num{text-align:right;font-variant-numeric:tabular-nums}
  td.t-ok{color:#047857}td.t-warn{color:#b45309}td.t-bad{color:#b91c1c}
  tbody tr:hover{background:#fafbff}
  .sec-note{font-size:12px;color:var(--muted);margin:10px 0 0}
  .bars{display:flex;flex-direction:column;gap:9px}
  .bar-row{display:grid;grid-template-columns:110px 1fr 78px;align-items:center;gap:10px;font-size:12px}
  .bar-label{color:#475569;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .bar-track{height:9px;background:#eef2f7;border-radius:999px;overflow:hidden}
  .bar-track i{display:block;height:100%;background:linear-gradient(90deg,#6366f1,#4f46e5);border-radius:999px}
  .bar-val{text-align:right;color:var(--muted);font-variant-numeric:tabular-nums}
  .donut-wrap{display:flex;gap:26px;align-items:center;flex-wrap:wrap}
  .donut{width:132px;height:132px;border-radius:50%;position:relative;flex:0 0 132px}
  .donut::after{content:"";position:absolute;inset:16px;background:#fff;border-radius:50%}
  .donut span{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;z-index:1;font-size:11px;color:var(--muted)}
  .donut b{font-size:15px;color:var(--ink)}
  .legend{list-style:none;margin:0;padding:0;display:grid;gap:6px;font-size:12px;min-width:180px}
  .legend li{display:flex;align-items:center;gap:7px;color:#475569}
  .legend i{width:9px;height:9px;border-radius:3px;display:inline-block}
  .legend b{margin-left:auto;color:var(--ink)}
  .timeline{list-style:none;margin:0;padding:0 0 0 4px;display:grid;gap:14px}
  .timeline li{display:flex;gap:10px;align-items:flex-start;font-size:13px}
  .timeline .dot{width:9px;height:9px;border-radius:50%;background:var(--accent);margin-top:6px;flex:0 0 9px}
  .timeline b{font-weight:600}
  .timeline p{margin:2px 0 0;color:var(--muted);font-size:12px}
  .cards{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px}
  .cards li{border:1px solid #eef2f7;border-radius:11px;padding:12px 14px;background:#fcfdff}
  .card-head{display:flex;align-items:center;gap:8px}
  .cards p{margin:5px 0;color:var(--muted);font-size:12px}
  .tag{font-size:11px;background:var(--accent-soft);color:#4338ca;border-radius:6px;padding:2px 7px}
  .card-meta{font-size:11px;color:#94a3b8}
  .split{display:grid;grid-template-columns:1fr 1fr;gap:12px}
  .split .card{margin:0}

  /* 需求抽屉 */
  .fab{position:fixed;right:26px;bottom:26px;z-index:40;border:0;border-radius:12px;background:var(--accent);color:#fff;padding:12px 18px;font-size:13px;cursor:pointer;box-shadow:0 8px 20px rgba(79,70,229,.28)}
  .fab:hover{background:#4338ca}
  .drawer{position:fixed;top:0;right:0;height:100vh;width:520px;max-width:100%;background:#fff;border-left:1px solid var(--line);transform:translateX(102%);transition:transform .22s ease;z-index:50;display:flex;flex-direction:column}
  .drawer.open{transform:none;box-shadow:-12px 0 40px rgba(15,23,42,.12)}
  .drawer-head{padding:16px 18px;border-bottom:1px solid var(--line);display:flex;align-items:center;gap:10px}
  .drawer-head h3{margin:0;font-size:15px}
  .drawer-head .close{margin-left:auto;border:0;background:#f1f5f9;border-radius:8px;width:30px;height:30px;cursor:pointer}
  .filters{display:flex;gap:6px;flex-wrap:wrap;padding:12px 18px;border-bottom:1px solid var(--line)}
  .filters button{border:1px solid var(--line);background:#f8fafc;border-radius:999px;padding:4px 11px;font-size:12px;color:#475569;cursor:pointer}
  .filters button.on{background:var(--accent);border-color:var(--accent);color:#fff}
  .drawer-body{flex:1;overflow:auto;padding:6px 12px 12px}
  .req{display:grid;grid-template-columns:22px 1fr;gap:8px;padding:10px 8px;border-bottom:1px solid #f1f5f9}
  .req:hover{background:#fafbff}
  .req input[type=checkbox]{margin-top:3px;accent-color:var(--accent)}
  .req .rtitle{display:flex;align-items:center;gap:7px;font-size:13px;font-weight:600}
  .req .rtype{font-size:11px;padding:1px 6px;border-radius:5px;background:#eef2ff;color:#4338ca;font-weight:500}
  .req .rtype.src{background:#ecfdf5;color:#047857}
  .req .rtype.dec{background:#fff7ed;color:#c2410c}
  .req .prio{font-size:11px;border-radius:5px;padding:1px 6px;background:#f1f5f9;color:#475569}
  .req .prio.p0{background:#fee2e2;color:#b91c1c}
  .req .delta{font-size:11px;padding:1px 6px;border-radius:5px;font-weight:600}
  .req .delta.add{background:#dcfce7;color:#15803d}
  .req .delta.mod{background:#dbeafe;color:#1d4ed8}
  .req .delta.gone{background:#f1f5f9;color:#94a3b8}
  .req p{margin:3px 0 0;color:var(--muted);font-size:12px}
  .req .src{font-size:11px;color:#94a3b8;margin-top:2px}
  .drawer-foot{border-top:1px solid var(--line);padding:12px 18px;display:flex;align-items:center;gap:10px;font-size:12px;color:var(--muted)}
  .drawer-foot button{margin-left:auto;border:0;border-radius:9px;background:var(--accent);color:#fff;padding:8px 14px;font-size:12px;cursor:pointer}
  .drawer-foot button:disabled{background:#c7d2fe;cursor:not-allowed}
  .newreq{display:flex;gap:6px;padding:10px 18px;border-bottom:1px solid var(--line)}
  .newreq input{flex:1;border:1px solid var(--line);border-radius:8px;padding:6px 9px;font-size:12px}
  .newreq select{border:1px solid var(--line);border-radius:8px;font-size:12px}
  .newreq button{border:0;background:#111827;color:#fff;border-radius:8px;padding:6px 11px;font-size:12px;cursor:pointer}
  .toast{position:fixed;left:50%;bottom:26px;transform:translate(-50%,20px);background:#111827;color:#fff;padding:9px 16px;border-radius:9px;font-size:12px;opacity:0;transition:.2s;z-index:60}
  .toast.on{opacity:1;transform:translate(-50%,0)}

  @media (max-width:960px){
    .shell{flex-direction:column}
    .side{position:static;width:auto;flex:none;height:auto;padding:10px;display:flex;gap:6px;overflow:auto}
    .brand{display:none}
    .nav-item{white-space:nowrap;margin:0;padding:7px 11px}
    .nav-item .ico{display:none}
    .main{padding:16px 14px 90px}
    .top{flex-direction:column}
    .top h1{font-size:18px}
    .split{grid-template-columns:1fr}
    .bar-row{grid-template-columns:84px 1fr 64px}
    .drawer{width:100%}
  }
</style>
</head>
<body data-provider="${esc(meta.provider || '')}">
<div class="shell">
  <aside class="side">
    <p class="brand">${esc(meta.brand || '售前演示')}</p>
    ${NAV(views)}
  </aside>
  <main class="main">
    <div class="top">
      <div>
        <h1>${esc(title)}</h1>
        <p>${esc(spec.subtitle || '')}</p>
      </div>
      <div class="chips">
        <span class="chip"><b>${views.length}</b> 个视图</span>
        <span class="chip"><b>${total}</b> 条需求</span>
        <span class="chip p0"><b>${p0}</b> 项 P0</span>
        <span class="chip">${esc(meta.version || 'v001')}</span>
      </div>
    </div>
    ${VIEWS(views)}
  </main>
</div>

<button class="fab" id="openReqs">需求清单 <b id="fabCount">${total}</b></button>
<div class="drawer" id="drawer">
  <div class="drawer-head">
    <h3>需求确认单</h3><span style="font-size:12px;color:#94a3b8" id="selCount">已选 0 条</span>
    <button class="close" id="closeReqs" aria-label="关闭">✕</button>
  </div>
  <div class="filters" id="filters">
    <button data-f="all" class="on">全部</button>
    <button data-f="delta" id="fDelta" hidden>本轮变更</button>
    <button data-f="功能">功能</button>
    <button data-f="数据源">数据源</button>
    <button data-f="待决策">待决策</button>
    <button data-f="P0">P0</button>
    <button data-f="P1">P1</button>
    <button data-f="P2">P2</button>
  </div>
  <div class="newreq">
    <input id="newTitle" placeholder="新增一条需求，回车提交">
    <select id="newType"><option>功能</option><option>数据源</option><option>待决策</option></select>
    <select id="newPrio"><option>P0</option><option>P1</option><option>P2</option></select>
    <button id="addReq">+ 添加</button>
  </div>
  <div class="drawer-body" id="reqList"></div>
  <div class="drawer-foot">
    <span id="totalCount"></span>
    <button id="copyReqs" disabled>复制已选为评审纪要</button>
  </div>
</div>
<div class="toast" id="toast"></div>
<script type="application/json" id="reqdata">${JSON.stringify(reqs).replace(/</g, '\\u003c')}</script>
<script type="application/json" id="reqdelta">${JSON.stringify(spec.reqDelta || null).replace(/</g, '\\u003c')}</script>
<script>
(function(){
  var $=function(s,e){return (e||document).querySelector(s)};
  var $$=function(s,e){return Array.prototype.slice.call((e||document).querySelectorAll(s))};
  var reqs=JSON.parse($('#reqdata').textContent);
  var rd=JSON.parse($('#reqdelta').textContent||'null')||{};
  var sel={}; var filter='all';

  function go(id){
    $$('.view').forEach(function(v){v.classList.toggle('active',v.id===id)});
    $$('.nav-item').forEach(function(n){n.classList.toggle('active',n.dataset.target===id)});
  }
  $$('.nav-item').forEach(function(n){n.addEventListener('click',function(ev){ev.preventDefault();history.replaceState(null,'','#'+n.dataset.target);go(n.dataset.target)})});
  if(location.hash){var h=location.hash.slice(1);if($('#'+h))go(h)}

  function typeClass(t){return t==='数据源'?'src':t==='待决策'?'dec':''}
  function render(){
    var list=$('#reqList'); list.innerHTML='';
    var shown=reqs.filter(function(r){
      if(filter==='all')return true;
      if(filter==='delta')return (rd.added&&rd.added.indexOf(r.id)>=0)||(rd.changed&&rd.changed.indexOf(r.id)>=0);
      if(filter==='P0'||filter==='P1'||filter==='P2')return r.priority===filter;
      return r.type===filter;
    });
    shown.forEach(function(r,idx){
      var real=reqs.indexOf(r);
      var row=document.createElement('div'); row.className='req';
      var box=document.createElement('input'); box.type='checkbox'; box.checked=!!sel[real];
      box.addEventListener('change',function(){sel[real]=box.checked;sync()});
      var body=document.createElement('div');
      var title=document.createElement('div'); title.className='rtitle';
      var dtag='';
      if(rd.added&&rd.added.indexOf(r.id)>=0)dtag='<span class="delta add">新增</span>';
      else if(rd.changed&&rd.changed.indexOf(r.id)>=0)dtag='<span class="delta mod">变更</span>';
      title.innerHTML='<span class="rtype '+typeClass(r.type)+'">'+r.type+'</span>'+r.id+' '+escapeHtml(r.title)+'<span class="prio '+(r.priority==='P0'?'p0':'')+'">'+r.priority+'</span>'+dtag;
      var desc=document.createElement('p'); desc.textContent=r.desc||'';
      body.appendChild(title); body.appendChild(desc);
      if(r.type==='数据源'&&r.source){
        var s=document.createElement('div'); s.className='src';
        s.textContent='来源：'+r.source+(r.fields?' · 字段：'+r.fields:'')+(r.freq?' · 频率：'+r.freq:'')+(r.caliber?' · 口径：'+r.caliber:'');
        body.appendChild(s);
      }
      row.appendChild(box); row.appendChild(body); list.appendChild(row);
    });
    $('#totalCount').textContent='共 '+reqs.length+' 条 · 当前显示 '+shown.length+' 条';
    sync();
  }
  function escapeHtml(s){return String(s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
  function sync(){
    var n=Object.keys(sel).filter(function(k){return sel[k]}).length;
    $('#selCount').textContent='已选 '+n+' 条';
    $('#copyReqs').disabled=n===0;
  }
  $$('#filters button').forEach(function(b){b.addEventListener('click',function(){
    filter=b.dataset.f; $$('#filters button').forEach(function(x){x.classList.toggle('on',x===b)}); render();
  })});

  var dN=((rd.added||[]).length+(rd.changed||[]).length);
  if(dN){var fb=$('#fDelta');fb.hidden=false;fb.innerHTML='本轮变更 <b>'+dN+'</b>'}
  $('#openReqs').addEventListener('click',function(){
    if(dN&&filter==='all'){filter='delta';$$('#filters button').forEach(function(x){x.classList.toggle('on',x.dataset.f==='delta')})}
    render();$('#drawer').classList.add('open')
  });
  $('#closeReqs').addEventListener('click',function(){$('#drawer').classList.remove('open')});

  function toast(t){var el=$('#toast');el.textContent=t;el.classList.add('on');setTimeout(function(){el.classList.remove('on')},1600)}
  $('#addReq').addEventListener('click',function(){
    var t=$('#newTitle').value.trim(); if(!t)return;
    var item={id:'N-'+(reqs.length+1),module:'现场新增',type:$('#newType').value,title:t,desc:'客户现场补充，待评审确认',priority:$('#newPrio').value};
    reqs.push(item); $('#newTitle').value=''; $('#fabCount').textContent=reqs.length; render(); toast('已新增 1 条');
  });
  $('#newTitle').addEventListener('keydown',function(e){if(e.key==='Enter')$('#addReq').click()});

  $('#copyReqs').addEventListener('click',function(){
    var picked=reqs.filter(function(_,i){return sel[i]});
    var lines=['# 需求评审纪要（'+picked.length+' 条）',''];
    picked.forEach(function(r){
      lines.push('- ['+r.priority+'] '+r.id+'（'+r.type+'）'+r.title+'：'+r.desc+(r.source?'（来源：'+r.source+'）':''));
    });
    var text=lines.join(String.fromCharCode(10));
    function done(){toast('已复制 '+picked.length+' 条为纪要')}
    if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(text).then(done).catch(fallback)}else fallback();
    function fallback(){var ta=document.createElement('textarea');ta.value=text;document.body.appendChild(ta);ta.select();try{document.execCommand('copy')}catch(e){}document.body.removeChild(ta);done()}
  });
  render();
})();
</script>
</body>
</html>`;
}
