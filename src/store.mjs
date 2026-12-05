import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(process.env.PREDEMO_DATA || path.join(process.cwd(), 'data'));

export const dirs = {
  root: ROOT,
  workspaces: path.join(ROOT, 'workspaces'),
  tokens: path.join(ROOT, 'tokens.json'),
};

const ID_SAFE = /^[A-Za-z0-9_-]{1,64}$/;

export function assertId(id, label = 'id') {
  if (!ID_SAFE.test(String(id || ''))) throw new HttpError(400, `invalid ${label}`);
  return id;
}

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function ensureDir(p) {
  fs.mkdirSync(p, { recursive: true });
  return p;
}

function ts36() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
}

function writeJson(file, obj) {
  ensureDir(path.dirname(file));
  fs.writeFileSync(file, JSON.stringify(obj, null, 2));
}

function readJson(file, fallback = null) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

export function init() {
  ensureDir(dirs.workspaces);
  if (!fs.existsSync(dirs.tokens)) writeJson(dirs.tokens, {});
}

const wsDir = (wid) => path.join(dirs.workspaces, assertId(wid, 'workspaceId'));
const sessDir = (wid, sid) => path.join(wsDir(wid), 'sessions', assertId(sid, 'sessionId'));

export function createWorkspace({ name, customer = '' }) {
  const wid = 'w' + ts36();
  const ws = {
    id: wid,
    name: name || '未命名客户',
    customer,
    createdAt: new Date().toISOString(),
  };
  writeJson(path.join(wsDir(wid), 'workspace.json'), ws);
  ensureDir(path.join(wsDir(wid), 'sessions'));
  return ws;
}

export function getWorkspace(wid) {
  const f = path.join(wsDir(wid), 'workspace.json');
  const ws = readJson(f);
  if (!ws) throw new HttpError(404, 'workspace not found');
  return ws;
}

export function listWorkspaces() {
  ensureDir(dirs.workspaces);
  return fs
    .readdirSync(dirs.workspaces)
    .filter((d) => !d.startsWith('.'))
    .map((d) => readJson(path.join(dirs.workspaces, d, 'workspace.json')))
    .filter(Boolean)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export function createSession(wid, { name, customer = '', goal = '' }) {
  getWorkspace(wid);
  const sid = 's' + ts36();
  const s = {
    id: sid,
    workspaceId: wid,
    name: name || '本次演示',
    customer,
    goal,
    createdAt: new Date().toISOString(),
    current: null,
    turns: [],
  };
  writeJson(path.join(sessDir(wid, sid), 'session.json'), s);
  ensureDir(path.join(sessDir(wid, sid), 'versions'));
  return s;
}

export function getSession(wid, sid) {
  const s = readJson(path.join(sessDir(wid, sid), 'session.json'));
  if (!s) throw new HttpError(404, 'session not found');
  return s;
}

export function saveSession(wid, sid, s) {
  writeJson(path.join(sessDir(wid, sid), 'session.json'), s);
}

export function listSessions(wid) {
  getWorkspace(wid);
  const d = path.join(wsDir(wid), 'sessions');
  if (!fs.existsSync(d)) return [];
  return fs
    .readdirSync(d)
    .map((sid) => readJson(path.join(d, sid, 'session.json')))
    .filter(Boolean);
}

export const versionName = (n) => 'v' + String(n).padStart(3, '0');
export const versionNumber = (v) => Number(String(v).replace(/^v/, ''));

export function versionPath(wid, sid, ver) {
  return path.join(sessDir(wid, sid), 'versions', assertId(ver, 'version'));
}

export function nextVersionNumber(wid, sid) {
  const d = path.join(sessDir(wid, sid), 'versions');
  ensureDir(d);
  const nums = fs
    .readdirSync(d)
    .map(versionNumber)
    .filter((n) => Number.isFinite(n));
  return (nums.length ? Math.max(...nums) : 0) + 1;
}

export function saveVersion(wid, sid, ver, payload) {
  const d = ensureDir(versionPath(wid, sid, ver));
  fs.writeFileSync(path.join(d, 'index.html'), payload.html);
  fs.writeFileSync(path.join(d, 'requirements.md'), payload.requirementsMd);
  fs.writeFileSync(path.join(d, 'playwright.spec.js'), payload.spec);
  writeJson(path.join(d, 'manifest.json'), payload.manifest);
  return d;
}

export function getVersion(wid, sid, ver) {
  const d = versionPath(wid, sid, ver);
  if (!fs.existsSync(path.join(d, 'manifest.json'))) throw new HttpError(404, 'version not found');
  return {
    dir: d,
    manifest: readJson(path.join(d, 'manifest.json')),
    htmlPath: path.join(d, 'index.html'),
    html: fs.readFileSync(path.join(d, 'index.html'), 'utf8'),
    requirementsMd: fs.readFileSync(path.join(d, 'requirements.md'), 'utf8'),
    spec: fs.readFileSync(path.join(d, 'playwright.spec.js'), 'utf8'),
  };
}

export function listVersions(wid, sid) {
  const d = path.join(sessDir(wid, sid), 'versions');
  if (!fs.existsSync(d)) return [];
  return fs
    .readdirSync(d)
    .filter((x) => /^v\d+$/.test(x))
    .sort()
    .map((v) => readJson(path.join(d, v, 'manifest.json')))
    .filter(Boolean);
}

/* ---------- 短链 token → 版本 ---------- */

function tokenMap() {
  return readJson(dirs.tokens, {}) || {};
}

export function createToken(wid, sid, ver) {
  const map = tokenMap();
  const alphabet = 'abcdefghijkmnpqrstuvwxyz23456789';
  let token;
  do {
    token = Array.from({ length: 8 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('');
  } while (map[token]);
  map[token] = { wid, sid, ver, at: new Date().toISOString() };
  writeJson(dirs.tokens, map);
  return token;
}

export function resolveToken(token) {
  assertId(token, 'token');
  const hit = tokenMap()[token];
  if (!hit) throw new HttpError(404, 'short link not found');
  return hit;
}

export const sessionPath = sessDir;
