import fs from 'node:fs';
import { spawn } from 'node:child_process';

const ARK_BASE = process.env.ARK_BASE || 'https://ark.cn-beijing.volces.com/api/v3';
const ARK_MODEL = process.env.ARK_MODEL || '';

export class ProviderError extends Error {}

/** 方舟 HTTP 通道（/api/v3/chat/completions） */
export async function callArk({ system, user, timeoutMs = Number(process.env.ARK_TIMEOUT_MS || 600000) }) {
  const key = process.env.ARK_API_KEY;
  if (!key) throw new ProviderError('缺少 ARK_API_KEY');
  if (!ARK_MODEL) throw new ProviderError('缺少 ARK_MODEL（形如 ep-xxxx 或 doubao-xxx）');

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${ARK_BASE}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model: ARK_MODEL,
        temperature: 0.3,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        ...(process.env.ARK_THINKING === 'off' ? { thinking: { type: 'disabled' } } : {}),
        ...(process.env.ARK_MAX_TOKENS ? { max_tokens: Number(process.env.ARK_MAX_TOKENS) } : {}),
      }),
      signal: ctrl.signal,
    });
    const body = await res.text();
    if (!res.ok) throw new ProviderError(`方舟返回 ${res.status}: ${body.slice(0, 300)}`);
    const data = JSON.parse(body);
    const content = data?.choices?.[0]?.message?.content;
    if (!content) throw new ProviderError('方舟返回内容为空');
    if (process.env.ARK_DEBUG_RAW) {
      try {
        const n = `${process.env.ARK_DEBUG_RAW}-${Date.now()}.txt`;
        (await import('node:fs')).writeFileSync(n, content || '');
        console.error('[ark] raw saved', n, 'finish:', data?.choices?.[0]?.finish_reason);
      } catch {}
    }
    return { content, usage: data.usage || null, provider: 'ark' };
  } catch (e) {
    if (e.name === 'AbortError') throw new ProviderError('方舟请求超时');
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * CLI 通道：把提示词喂给任意命令行工具（arkcli / 豆包 cli / 自建脚本），读回 stdout。
 * 约定：PREDEMO_CLI_CMD="arkcli chat --model ep-xxx"，提示词走 stdin，模型原文输出走 stdout。
 */
export async function callCli({ system, user, timeoutMs = 300000 }) {
  const cmd = process.env.PREDEMO_CLI_CMD;
  if (!cmd || !cmd.trim()) throw new ProviderError('缺少 PREDEMO_CLI_CMD（例如 arkcli chat --model ep-xxx）');

  const bin = cmd.trim().split(/\s+/)[0];
  if (!fs.existsSync(bin) && !which(bin)) throw new ProviderError(`CLI 不存在：${bin}`);

  const prompt = `【系统】${system}\n\n【用户】${user}\n`;
  const args = cmd.trim().split(/\s+/).slice(1);

  const out = await new Promise((resolve, reject) => {
    const p = spawn(bin, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      p.kill('SIGKILL');
      reject(new ProviderError('CLI 调用超时'));
    }, timeoutMs);
    p.stdout.on('data', (d) => (stdout += d));
    p.stderr.on('data', (d) => (stderr += d));
    p.on('error', (e) => {
      clearTimeout(timer);
      reject(new ProviderError(`CLI 启动失败：${e.message}`));
    });
    p.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0) reject(new ProviderError(`CLI 退出码 ${code}：${stderr.slice(0, 300)}`));
      else if (!stdout.trim()) reject(new ProviderError('CLI 输出为空'));
      else resolve(stdout);
    });
    p.stdin.write(prompt);
    p.stdin.end();
  });

  return { content: out, provider: 'cli' };
}

function which(bin) {
  const paths = (process.env.PATH || '').split(':').filter(Boolean);
  return paths.some((p) => {
    try {
      return fs.existsSync(`${p}/${bin}`);
    } catch {
      return false;
    }
  });
}

export function resolveProvider(name) {
  const want = name || process.env.PREDEMO_PROVIDER || 'auto';
  if (want === 'mock') return { name: 'mock', call: null };
  if (want === 'ark') {
    if (!process.env.ARK_API_KEY) throw new ProviderError('PREDEMO_PROVIDER=ark 但未设置 ARK_API_KEY');
    return { name: 'ark', call: callArk };
  }
  if (want === 'cli') return { name: 'cli', call: callCli };
  if (want === 'auto') {
    if (process.env.ARK_API_KEY && ARK_MODEL) return { name: 'ark', call: callArk };
    if (process.env.PREDEMO_CLI_CMD) return { name: 'cli', call: callCli };
    return { name: 'mock', call: null };
  }
  throw new ProviderError(`未知 provider：${want}`);
}
