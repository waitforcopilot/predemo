#!/usr/bin/env node
/**
 * 移动端真实渲染检查：375px 宽是否有横向溢出、tab 能否点击、需求卡是否可见。
 * 用法：node scripts/mobile-check.mjs <url>
 */
import { chromium } from '@playwright/test';

const url = process.argv[2];
if (!url) {
  console.error('用法：node scripts/mobile-check.mjs <url>');
  process.exit(1);
}

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 375, height: 760 } });

const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('pageerror', (e) => errors.push(String(e)));

await page.goto(url, { waitUntil: 'domcontentloaded' });

const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const tabs = await page.locator('.tab').count();
const reqs = await page.locator('.req').count();
const title = await page.title();

// 点第二个 tab，确认面板切换
const second = page.locator('.tab').nth(1);
const key = await second.getAttribute('data-view');
await second.click();
const visible = await page.locator(`#view-${key}`).isVisible();

await page.screenshot({ path: '/tmp/predemo-mobile-check.png', fullPage: false });

console.log(JSON.stringify({ title, overflow, tabs, reqs, switched: visible, errors }, null, 2));

await browser.close();
const bad = overflow > 2 || !visible || errors.length > 0;
process.exit(bad ? 1 : 0);
