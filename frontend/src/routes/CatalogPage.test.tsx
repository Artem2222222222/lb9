import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { expect, test } from 'vitest'

import { makeProduct } from '../test/fixtures'
import { renderRoute } from '../test/render'
import { server } from '../test/server'
import CatalogPage from './CatalogPage'

test('показывает товары и их количество', async () => {
  renderRoute(<CatalogPage />)
  expect(await screen.findByText('Книга «Канбан»')).toBeInTheDocument()
  expect(screen.getByText('Найдено: 2')).toBeInTheDocument()
  expect(screen.getByText('1 290 ₽')).toBeInTheDocument()
})

test('передаёт фильтры из адреса в запрос к API', async () => {
  let requested = ''
  server.use(
    http.get('*/api/catalog/products/', ({ request }) => {
      requested = new URL(request.url).search
      return HttpResponse.json({ count: 0, next: null, previous: null, results: [] })
    }),
  )
  renderRoute(<CatalogPage />, '/?category=books&ordering=-price&in_stock=true')
  expect(await screen.findByText(/Ничего не найдено/)).toBeInTheDocument()
  expect(new URLSearchParams(requested).get('category')).toBe('books')
  expect(new URLSearchParams(requested).get('ordering')).toBe('-price')
})

test('сортировка меняет адрес и сбрасывает страницу', async () => {
  renderRoute(<CatalogPage />, '/?page=2')
  await screen.findByText('Книга «Канбан»')
  await userEvent.selectOptions(screen.getByLabelText('Сортировка'), '-price')
  expect(screen.getByTestId('location')).toHaveTextContent('/?ordering=-price')
})

test('при ошибке сервера показывает сообщение и кнопку повтора', async () => {
  server.use(
    http.get('*/api/catalog/products/', () =>
      HttpResponse.json({ detail: 'Сервис недоступен' }, { status: 503 }),
    ),
  )
  renderRoute(<CatalogPage />)
  expect(await screen.findByRole('alert')).toHaveTextContent('Сервис недоступен')
  expect(screen.getByRole('button', { name: 'Повторить' })).toBeInTheDocument()
})

test('показывает номера страниц, когда товаров больше страницы', async () => {
  const results = Array.from({ length: 12 }, (_, index) =>
    makeProduct({ id: index + 1, name: `Товар ${index + 1}`, slug: `p-${index + 1}` }),
  )
  server.use(
    http.get('*/api/catalog/products/', () =>
      HttpResponse.json({
        count: 30,
        next: 'http://localhost/api/catalog/products/?page=2',
        previous: null,
        results,
      }),
    ),
  )
  renderRoute(<CatalogPage />)
  await screen.findByText('Найдено: 30')
  // Размер страницы (12) задан на сервере: 30 товаров — это три страницы, а не две.
  expect(screen.getByRole('navigation', { name: 'Страницы' })).toHaveTextContent('3')
})

test('при пустом результате предлагает похожий товар', async () => {
  server.use(
    http.get('*/api/catalog/products/', () =>
      HttpResponse.json({ count: 0, next: null, previous: null, results: [] }),
    ),
    http.get('*/api/catalog/products/suggest/', () =>
      HttpResponse.json({ query: 'канбн', suggestion: { name: 'Книга «Канбан»', slug: 'bk-007' } }),
    ),
  )
  renderRoute(<CatalogPage />, '/?q=канбн')
  const link = await screen.findByRole('link', { name: 'Книга «Канбан»' })
  expect(link).toHaveAttribute('href', '/products/bk-007')
  expect(screen.getByText(/Возможно, вы искали/)).toBeInTheDocument()
})

test('за 300 мс ввода уходит один запрос', async () => {
  let requests = 0
  server.use(
    http.get('*/api/catalog/products/', () => {
      requests += 1
      return HttpResponse.json({ count: 0, next: null, previous: null, results: [] })
    }),
  )
  renderRoute(<CatalogPage />)
  await screen.findByText(/Ничего не найдено/)
  const afterFirstLoad = requests

  await userEvent.type(screen.getByLabelText('Поиск'), 'канбан')
  await waitFor(() => expect(requests).toBe(afterFirstLoad + 1))
  // Шесть нажатий клавиш — одно обращение к API: без общей задержки их было бы шесть.
  expect(requests).toBe(afterFirstLoad + 1)
})
