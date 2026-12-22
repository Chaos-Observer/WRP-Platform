import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests/browser',
  testIgnore: '**/production/**',
  fullyParallel: false,
  reporter: process.env.GITHUB_ACTIONS ? './tools/ci-reporter.mjs' : 'list',
  // Real native fixtures plus software WebGL share this test machine.
  workers: 1,
  use: { baseURL: 'http://127.0.0.1:4180', channel: process.env.WRP_BROWSER || 'chrome', headless: true, launchOptions: { args: ['--enable-unsafe-swiftshader'] } },
  webServer: {
    command: 'node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 4180 --strictPort',
    url: 'http://127.0.0.1:4180',
    reuseExistingServer: false,
  },
})
