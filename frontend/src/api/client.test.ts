import { http, HttpResponse } from 'msw'
import { beforeEach, expect, test } from 'vitest'

import { tokens } from '../auth/tokens'
import { server } from '../test/server'
import { api, toApiError } from './client'

beforeEach(() => localStorage.clear())

test('toApiError раскладывает ошибки DRF по полям', () => {
  const response = new Response(null, { status: 400 })
  const error = toApiError(response, { phone: ['Неверный номер'], detail: undefined })
  expect(error.fields).toEqual({ phone: ['Неверный номер'] })
  expect(error.message).toBe('Неверный номер')
  expect(toApiError(response, ['Вы уже оставили отзыв']).message).toBe('Вы уже оставили отзыв')
  expect(toApiError(response, { detail: 'Корзина пуста.' }).message).toBe('Корзина пуста.')
  expect(toApiError(new Response(null, { status: 500 }), null).message).toBe(
    'Сервер ответил ошибкой 500',
  )
})

test('два запроса с просроченным токеном вызывают одно обновление', async () => {
  tokens.save({ access: 'old', refresh: 'refresh-token' })
  let refreshCalls = 0
  server.use(
    http.post('*/api/auth/token/refresh/', () => {
      refreshCalls += 1
      return HttpResponse.json({ access: 'new' })
    }),
    http.get('*/api/auth/me/', ({ request }) =>
      request.headers.get('Authorization') === 'Bearer new'
        ? HttpResponse.json({
            id: 1,
            username: 'buyer',
            email: '',
            first_name: '',
            last_name: '',
            is_manager: false,
          })
        : HttpResponse.json({ detail: 'Token is invalid' }, { status: 401 }),
    ),
  )

  // Оба запроса уходят одновременно — ровно так их отправляет загрузка страницы
  // (me, cart, orders). Без общей переменной refreshing обновлений было бы два.
  const [first, second] = await Promise.all([api.GET('/api/auth/me/'), api.GET('/api/auth/me/')])

  expect(first.data?.username).toBe('buyer')
  expect(second.data?.username).toBe('buyer')
  expect(refreshCalls).toBe(1)
  expect(tokens.access()).toBe('new')
})

test('испорченный refresh — запрос повторяется без токена', async () => {
  tokens.save({ access: 'broken', refresh: 'broken' })
  server.use(
    http.post('*/api/auth/token/refresh/', () =>
      HttpResponse.json({ detail: 'Token is invalid' }, { status: 401 }),
    ),
    http.get('*/api/catalog/products/suggest/', ({ request }) => {
      // Каталог открыт, но испорченный заголовок DRF отвергает: запрос должен
      // уйти повторно без Authorization.
      if (request.headers.get('Authorization')) {
        return HttpResponse.json({ detail: 'Given token not valid' }, { status: 401 })
      }
      return HttpResponse.json({ query: '', suggestion: null })
    }),
  )

  const { data } = await api.GET('/api/catalog/products/suggest/', { params: { query: { q: '' } } })

  expect(data).toEqual({ query: '', suggestion: null })
  expect(tokens.access()).toBeNull()
  expect(tokens.refresh()).toBeNull()
})
