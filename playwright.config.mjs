import { defineConfig } from '@playwright/test';

// 复用本机已装 Chrome，不下载 Playwright 自带浏览器（省 ~150MB）
export default defineConfig({
  testDir: './data',
  timeout: 30000,
  reporter: [['list']],
  use: {
    channel: 'chrome',
    headless: true,
    viewport: { width: 1280, height: 860 },
    ignoreHTTPSErrors: true,
  },
  outputDir: './test-results',
});
