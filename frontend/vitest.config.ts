import react from '@vitejs/plugin-react'
import { configDefaults, defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  test: {
    // Тесты выполняются в браузерном окружении внутри Node.js.
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    // e2e-тесты Playwright не должны запускаться Vitest-ом: у них свой раннер.
    exclude: [...configDefaults.exclude, 'e2e/**'],
  },
})
