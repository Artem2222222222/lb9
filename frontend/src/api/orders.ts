import { keepPreviousData, queryOptions } from '@tanstack/react-query'

import { api, toApiError, type OrderStatus } from './client'

/** Список заказов: покупатель видит свои, менеджер — все и с фильтром по статусу. */
export const ordersQuery = (params: { page?: number; status?: OrderStatus }) =>
  queryOptions({
    queryKey: ['orders', 'list', params],
    queryFn: async ({ signal }) => {
      const { data, error, response } = await api.GET('/api/orders/', {
        params: { query: params },
        signal,
      })
      if (error) throw toApiError(response, error)
      return data
    },
    // Со сменой страницы или фильтра прошлый список остаётся на экране, пока грузится новый.
    placeholderData: keepPreviousData,
  })

export const orderQuery = (id: number) =>
  queryOptions({
    queryKey: ['orders', 'detail', id],
    queryFn: async ({ signal }) => {
      const { data, error, response } = await api.GET('/api/orders/{id}/', {
        params: { path: { id } },
        signal,
      })
      if (error) throw toApiError(response, error)
      return data
    },
  })
