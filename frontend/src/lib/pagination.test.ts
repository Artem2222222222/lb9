import { describe, expect, test } from 'vitest'

import { pageNumbers } from './pagination'

describe('pageNumbers', () => {
  test('считает страницы по размеру полной страницы, а не по константе', () => {
    expect(
      pageNumbers({ count: 30, resultsOnPage: 12, hasNext: true, currentPage: 1 }),
    ).toEqual([1, 2, 3])
  })

  test('последняя страница определяется по отсутствию next', () => {
    expect(
      pageNumbers({ count: 30, resultsOnPage: 6, hasNext: false, currentPage: 3 }),
    ).toEqual([1, 2, 3])
  })

  test('одна страница — навигация не нужна', () => {
    expect(
      pageNumbers({ count: 12, resultsOnPage: 12, hasNext: false, currentPage: 1 }),
    ).toEqual([1])
  })
})
