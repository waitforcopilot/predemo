#!/usr/bin/env node
/**
 * 假 CLI：模拟 arkcli / 豆包 cli 这类「提示词走 stdin、模型原文走 stdout」的命令行。
 * 用途：在没有 API Key 时验证 PREDEMO_CLI_CMD 通道是否真正打通（spawn / stdin / stdout / 超时 / 退出码）。
 */
let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (d) => (buf += d));
process.stdin.on('end', () => {
  const tab = (k, label) => `<button data-view="${k}">${label}</button>`;
  const panel = (k, label) =>
    `<section class="panel" id="view-${k}"><h2>${label}</h2><p>${label} 演示内容（由假 CLI 生成，用于验证通道）</p><div class="req">需求占位</div></section>`;
  const reqs = [
    ['F-01', 'P0'],
    ['F-02', 'P0'],
    ['F-03', 'P1'],
    ['F-04', 'P1'],
    ['D-05', 'P0'],
    ['D-06', 'P1'],
    ['Q-07', 'P0'],
    ['Q-08', 'P2'],
  ].map(([id, p]) => ({ id, module: '通道验证', type: id.startsWith('D') ? '数据源' : id.startsWith('Q') ? '待决策' : '功能', title: `条目 ${id}`, desc: '由假 CLI 输出', priority: p }));

  const html = `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>CLI 通道验证页</title></head>
<body>
${tab('a', '模块A')}${tab('b', '模块B')}${tab('c', '模块C')}
${panel('a', '模块A')}${panel('b', '模块B')}${panel('c', '模块C')}
<p>prompt 长度：${buf.length} 字符</p>
</body></html>`;

  process.stdout.write(JSON.stringify({ title: 'CLI 通道验证页', html, requirements: reqs, notes: ['由 fake-arkcli 生成'] }));
});
