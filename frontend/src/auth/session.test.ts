import { http, HttpResponse } from 'msw'
import { beforeEach, expect, test } from 'vitest'

import { guestCart } from '../cart/guestCart'
import { queryClient } from '../queryClient'
import { makeProduct } from '../test/fixtures'
import { server } from '../test/server'
import { login, requireUser } from './session'

beforeEach(() => {
  localStorage.clear()
  guestCart.clear()
  queryClient.clear()
})

test('requireUser отправляет гостя на вход с адресом возврата', async () => {
  const error = await requireUser(new Request('http://localhost/checkout?step=1')).catch((e) => e)
  expect(error).toBeInstanceOf(Response)
  // next — именно путь со строкой запроса: после входа покупатель вернётся туда же.
  expect(error.headers.get('Location')).toBe('/login?next=%2Fcheckout%3Fstep%3D1')
})

test('при входе гостевая корзина переносится на сервер', async () => {
  let merged: unknown = null
  server.use(
    http.post('*/api/auth/token/', () => HttpResponse.json({ access: 'a', refresh: 'r' })),
    http.post('*/api/cart/merge/', async ({ request }) => {
      merged = await request.json()
      return HttpResponse.json({ items: [], count: 0, total: '0.00' })
    }),
    http.get('*/api/auth/me/', () =>
      HttpResponse.json({
        id: 1,
        username: 'buyer',
        email: '',
        first_name: '',
        last_name: '',
        is_manager: false,
      }),
    ),
  )
  guestCart.add(makeProduct({ id: 7, stock: 5 }))
  guestCart.add(makeProduct({ id: 7, stock: 5 }))

  await login('buyer', 'secret')

  expect(merged).toEqual({ items: [{ product: 7, quantity: 2, variant: null }] })
  expect(guestCart.items()).toEqual([])
})

test('неверный пароль — понятное сообщение', async () => {
  server.use(
    http.post('*/api/auth/token/', () =>
      HttpResponse.json(
        { detail: 'No active account found with the given credentials' },
        { status: 401 },
      ),
    ),
  )
  await expect(login('buyer', 'wrong')).rejects.toThrow('Неверное имя пользователя или пароль')
})

test('регистрация входит тем же логином и паролем', async () => {
  let registered: unknown = null
  server.use(
    http.post('*/api/auth/register/', async ({ request }) => {
      registered = await request.json()
      return HttpResponse.json({ id: 5, username: 'ivan', email: 'i@example.com' }, { status: 201 })
    }),
    http.post('*/api/auth/token/', () => HttpResponse.json({ access: 'a', refresh: 'r' })),
    http.get('*/api/auth/me/', () =>
      HttpResponse.json({
        id: 5,
        username: 'ivan',
        email: 'i@example.com',
        first_name: '',
        last_name: '',
        is_manager: false,
      }),
    ),
  )

  const { register, meQuery } = await import('./session')
  await register({ username: 'ivan', email: 'i@example.com', password: 'Reactdjango2026' })

  expect(registered).toEqual({
    username: 'ivan',
    email: 'i@example.com',
    password: 'Reactdjango2026',
  })
  // Регистрация входит сама: «кто я» сразу отвечает новым пользователем.
  await expect(queryClient.fetchQuery(meQuery())).resolves.toMatchObject({ username: 'ivan' })
})
