import { defineConfig } from '@playwright/test'
export default defineConfig({
  webServer: {
    command: 'npm run build && npm run preview -- --port 4198 --strictPort',
    url: 'http://localhost:4198',
    timeout: 60000,
  },
  use: { baseURL: 'http://localhost:4198', channel: 'chrome' },
  testDir: 'tests',
})
