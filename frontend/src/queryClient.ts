import { QueryClient } from '@tanstack/react-query'

import { ApiError } from './api/client'

// Один клиент кэша на всё приложение: одинаковый ключ — одни данные для всех компонентов.
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30 * 1000,
      // Ошибки 4xx повторять бессмысленно: товар не появится от второй попытки.
      retry: (failureCount, error) =>
        !(error instanceof ApiError && error.status < 500) && failureCount < 2,
    },
  },
})
