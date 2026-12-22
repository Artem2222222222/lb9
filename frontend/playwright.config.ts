import { defineConfig, devices } from '@playwright/test'

// Тесты идут против уже запущенного магазина: dev (docker compose up) или стенд.
// Адрес стенда можно переопределить переменной E2E_BASE_URL.
export default defineConfig({
  testDir: './e2e',
  // Заказы и статусы меняют общие данные: параллельные файлы мешали бы друг другу.
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: 'list',
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:5173',
    ignoreHTTPSErrors: true,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
})
