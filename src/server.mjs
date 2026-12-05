import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { URL } from 'node:url';
import {
  HttpError,
  createSession,
  createWorkspace,
  getSession,
  getVersion,
  init,
  listSessions,
  listVersions,
  listWorkspaces,
  resolveToken,
} from './store.mjs';
import { diffVersions, exportVersion, generateVersion, validatePrototype } from './core.mjs';
import { dashboardPage, workspacePage } from './console.mjs';

const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || '127.0.0.1';
const PUBLIC_BASE = process.env.PREDEMO_PUBLIC_BASE || `http://${HOST}:${PORT}`;

init();

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj, null, 2);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(body) });
  res.end(body);
}

function readBody(req, limit = 2 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(new HttpError(413, 'body too large'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new HttpError(400, 'invalid json body'));
      }
    });
    req.on('error', reject);
  });
}

const page = (title, inner) => `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<style>body{font:14px/1.6 -apple-system,"PingFang SC",sans-serif;margin:0;background:#f6f8fb;color:#111827}
header{background:#1d4ed8;color:#fff;padding:18px 24px}header h1{margin:0;font-size:20px}
main{padding:20px 24px}section{background:#fff;border-radius:10px;padding:16px;margin-bottom:16px;box-shadow:0 1px 2px rgba(0,0,0,.06)}
h2{font-size:15px;margin:0 0 10px}ul{margin:0;padding-left:18px}li{margin:4px 0}
a{color:#1d4ed8}code{background:#f3f4f6;padding:1px 5px;border-radius:4px}</style></head>
<body><header><h1>${title}</h1></header><main>${inner}</main></body></html>`;

const routes = [
  ['GET', /^\/healthz$/, () => ({ ok: true, provider: process.env.PREDEMO_PROVIDER || 'auto', base: PUBLIC_BASE })],
  ['GET', /^\/api\/workspaces$/, () => listWorkspaces()],
  [
    'POST',
    /^\/api\/workspaces$/,
    async (m, req) => createWorkspace(await readBody(req)),
  ],
  [
    'POST',
    /^\/api\/workspaces\/([^/]+)\/sessions$/,
    async (m, req) => createSession(m[1], await readBody(req)),
  ],
  ['GET', /^\/api\/workspaces\/([^/]+)\/sessions$/, (m) => listSessions(m[1])],
  ['GET', /^\/api\/workspaces\/([^/]+)\/sessions\/([^/]+)\/versions$/, (m) => listVersions(m[1], m[2])],
  ['GET', /^\/api\/workspaces\/([^/]+)\/sessions\/([^/]+)\/diff$/, (m, req, u) => {
    const a = u.searchParams.get('a');
    const b = u.searchParams.get('b');
    if (!a || !b) throw new HttpError(400, 'need ?a=&b=');
    return diffVersions(m[1], m[2], a, b);
  }],
  ['POST', /^\/api\/workspaces\/([^/]+)\/sessions\/([^/]+)\/export$/, async (m, req) => {
    const body = await readBody(req);
    const { ver } = body;
    if (!ver) throw new HttpError(400, 'need ver');
    return { dir: exportVersion(m[1], m[2], ver) };
  }],
];

function protoResponse(res, token) {
  const { wid, sid, ver } = resolveToken(token);
  const v = getVersion(wid, sid, ver);
  const body = v.html;
  res.writeHead(200, {
    'content-type': 'text/html; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    // 演示页允许被控制台 iframe 嵌入；只放行内联资源
    'content-security-policy':
      "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'",
    'x-content-type-options': 'nosniff',
    'cache-control': 'no-store',
  });
  res.end(body);
}

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, PUBLIC_BASE);
  const p = u.pathname;

  try {
    if (p === '/healthz') {
      sendJson(res, 200, { ok: true, provider: process.env.PREDEMO_PROVIDER || 'auto', base: PUBLIC_BASE });
      return;
    }

    // 控制台页面：首页（项目列表）/ 工作台
    if (req.method === 'GET') {
      const wp = p.match(/^\/w\/([^/]+)(?:\/s\/([^/]+))?\/?(?:index\.html)?$/);
      if (p === '/' || p === '/index.html' || wp) {
        const html = wp ? workspacePage(wp[1], wp[2] || null) : dashboardPage();
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-length': Buffer.byteLength(html) });
        res.end(html);
        return;
      }
    }

    const d = p.match(/^\/d\/([A-Za-z0-9_-]+)$/);
    if (d) return protoResponse(res, d[1]);

    // 会话消息（支持 SSE）
    const msg = p.match(/^\/api\/workspaces\/([^/]+)\/sessions\/([^/]+)\/messages$/);
    if (msg && req.method === 'POST') {
      const body = await readBody(req, 8 * 1024 * 1024);
      if (!body.text || !String(body.text).trim()) throw new HttpError(400, 'need text');
      const stream = body.stream === true || u.searchParams.get('stream') === '1';
      if (stream) {
        res.writeHead(200, {
          'content-type': 'text/event-stream',
          'cache-control': 'no-cache',
          connection: 'keep-alive',
        });
        const send = (ev) => res.write(`event: ${ev.stage}\ndata: ${JSON.stringify(ev)}\n\n`);
        try {
          const out = await generateVersion({
            wid: msg[1],
            sid: msg[2],
            text: body.text,
            provider: body.provider,
            onEvent: send,
          });
          res.write(`event: final\ndata: ${JSON.stringify({ ver: out.ver, url: out.url, requirements: out.manifest.requirements.length, views: out.manifest.views.length, usage: out.manifest.usage, modelMs: out.manifest.modelMs, reqDelta: out.manifest.reqDelta, checks: out.validation.checks })}\n\n`);
        } catch (e) {
          res.write(`event: error\ndata: ${JSON.stringify({ message: e.message, validation: e.validation || null })}\n\n`);
        }
        res.end();
        return;
      }
      const out = await generateVersion({
        wid: msg[1],
        sid: msg[2],
        text: body.text,
        provider: body.provider,
      });
      sendJson(res, 200, {
        ver: out.ver,
        url: out.url,
        token: out.token,
        title: out.manifest.title,
        requirements: out.manifest.requirements.length,
        views: out.manifest.views.length,
        usage: out.manifest.usage,
        modelMs: out.manifest.modelMs,
        reqDelta: out.manifest.reqDelta,
        checks: out.validation.checks,
        specPath: out.specPath,
      });
      return;
    }

    for (const [method, re, handler] of routes) {
      if (method !== req.method) continue;
      const m = p.match(re);
      if (!m) continue;
      const out = await handler(m, req, u);
      sendJson(res, 200, out);
      return;
    }

    throw new HttpError(404, 'not found');
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    sendJson(res, status, { error: e.message, validation: e.validation || null });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`[predemo] http://${HOST}:${PORT}  provider=${process.env.PREDEMO_PROVIDER || 'auto'}  data=${path.resolve(process.env.PREDEMO_DATA || 'data')}`);
});
