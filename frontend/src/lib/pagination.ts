/**
 * Номера страниц для навигации.
 *
 * Размер страницы задан на сервере (DRF PAGE_SIZE), и дублировать его константой
 * нельзя: при изменении настройки ссылки начали бы врать. Признак «есть следующая
 * страница» приходит от сервера, а из него выводится и число страниц: если `next`
 * есть, то страница полная и её длина равна размеру страницы, иначе текущая — последняя.
 */
export function pageNumbers({
  count,
  resultsOnPage,
  hasNext,
  currentPage,
}: {
  count: number
  resultsOnPage: number
  hasNext: boolean
  currentPage: number
}): number[] {
  if (count <= 0 || currentPage < 1) return []
  const total = hasNext && resultsOnPage > 0 ? Math.ceil(count / resultsOnPage) : currentPage
  return Array.from({ length: Math.max(total, currentPage) }, (_, index) => index + 1)
}
