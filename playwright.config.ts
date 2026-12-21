import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './browser-tests',
  testIgnore: '**/production/**',
  fullyParallel: false,
  // Real native fixtures plus software WebGL share this test machine.
  workers: 1,
  use: { baseURL: 'http://127.0.0.1:4180', channel: 'chrome', headless: true, launchOptions: { args: ['--enable-unsafe-swiftshader'] } },
  webServer: {
    command: 'node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 4180 --strictPort',
    url: 'http://127.0.0.1:4180',
    reuseExistingServer: false,
  },
})
