import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'e2e',
  testMatch: process.env.FIRESTORE_EMULATOR_HOST ? 'firebase.spec.ts' : 'flows.spec.ts',
  workers: 1,
  retries: 0,
  timeout: 60000,
  expect: { timeout: 10000 },
  use: { baseURL: 'http://127.0.0.1:5190', channel: process.env.CHROME_CHANNEL || undefined },
  globalSetup: './e2e/setup.ts',
})
