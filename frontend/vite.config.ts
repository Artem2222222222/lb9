import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// На компьютере Django доступен как 127.0.0.1:8000, внутри сети compose — как web:8000.
const apiTarget = process.env.VITE_PROXY_TARGET ?? 'http://127.0.0.1:8000'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      // changeOrigin: false — Django видит Host localhost:5173, а не web:8000
      // (последнего нет в ALLOWED_HOSTS, и он ответил бы 400 DisallowedHost).
      '/api': { target: apiTarget, changeOrigin: false },
      // Картинки товаров: сериализатор строит адрес по Host, то есть localhost:5173.
      '/media': { target: apiTarget, changeOrigin: false },
    },
    watch: {
      // Файлы проекта лежат вне WSL2: события изменения не доходят до контейнера.
      usePolling: process.env.VITE_USE_POLLING === '1',
    },
  },
})
