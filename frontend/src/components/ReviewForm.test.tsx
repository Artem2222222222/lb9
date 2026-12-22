import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { expect, test } from 'vitest'

import { server } from '../test/server'
import ReviewForm from './ReviewForm'

function renderForm(slug = 'bk-001') {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={queryClient}>
      <ReviewForm slug={slug} />
    </QueryClientProvider>,
  )
}

test('повторный отзыв: ответ 400 списком показывается над формой', async () => {
  server.use(
    http.post('*/api/catalog/products/bk-001/reviews/', () =>
      // DRF отвечает на ValidationError строкой — то есть списком, а не объектом.
      HttpResponse.json(['Вы уже оставили отзыв на этот товар.'], { status: 400 }),
    ),
  )
  renderForm()

  await userEvent.type(screen.getByLabelText('Отзыв'), 'Отличная книга, советую всем')
  await userEvent.click(screen.getByRole('button', { name: 'Отправить отзыв' }))

  const alert = await screen.findByRole('alert')
  expect(alert).toHaveTextContent('Вы уже оставили отзыв на этот товар.')
})

test('оценка и текст уходят на сервер, форма очищается', async () => {
  let body: unknown = null
  server.use(
    http.post('*/api/catalog/products/bk-001/reviews/', async ({ request }) => {
      body = await request.json()
      return HttpResponse.json(
        { id: 1, author: 'buyer', rating: 4, text: 'Хорошая книга', created_at: '2026-01-01T00:00:00Z' },
        { status: 201 },
      )
    }),
  )
  renderForm()

  // Звёзды доступны с клавиатуры: role=radio и стрелки, как у радиокнопок.
  await userEvent.click(screen.getByRole('radio', { name: '4 из 5' }))
  await userEvent.type(screen.getByLabelText('Отзыв'), 'Хорошая книга, читается легко')
  await userEvent.click(screen.getByRole('button', { name: 'Отправить отзыв' }))

  expect(body).toEqual({ rating: 4, text: 'Хорошая книга, читается легко' })
  expect(await screen.findByLabelText('Отзыв')).toHaveValue('')
})

test('слишком короткий отзыв не отправляется на сервер', async () => {
  let called = false
  server.use(
    http.post('*/api/catalog/products/bk-001/reviews/', () => {
      called = true
      return HttpResponse.json({}, { status: 201 })
    }),
  )
  renderForm()

  await userEvent.type(screen.getByLabelText('Отзыв'), 'Ок')
  await userEvent.click(screen.getByRole('button', { name: 'Отправить отзыв' }))

  expect(await screen.findByText('Расскажите хотя бы в двух словах')).toBeInTheDocument()
  expect(called).toBe(false)
})
