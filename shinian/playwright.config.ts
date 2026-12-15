import { defineConfig } from '@playwright/test';

// 四个目标视口：小屏手机、大屏手机、手机横屏、平板。
// 跑的是构建好的网页（和交付的一样），没有接模型：理解走本机规则，模型超时用测试档案模拟。
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  expect: { timeout: 8_000 },
  fullyParallel: true,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:4173',
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
    trace: 'off',
  },
  projects: [
    { name: 'phone-360', use: { viewport: { width: 360, height: 800 }, hasTouch: true } },
    { name: 'phone-412', use: { viewport: { width: 412, height: 915 }, hasTouch: true } },
    { name: 'landscape-800', use: { viewport: { width: 800, height: 360 }, hasTouch: true } },
    { name: 'tablet-1024', use: { viewport: { width: 1024, height: 768 }, hasTouch: true } },
  ],
  webServer: {
    command: 'npm run build && npx vite preview --port 4173 --strictPort --host 127.0.0.1',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
