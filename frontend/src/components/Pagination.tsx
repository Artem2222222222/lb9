import { Link, useSearchParams } from 'react-router'

import { pageNumbers } from '../lib/pagination'

export default function Pagination({
  count,
  resultsOnPage,
  hasNext,
}: {
  count: number
  resultsOnPage: number
  hasNext: boolean
}) {
  const [searchParams] = useSearchParams()
  const page = Number(searchParams.get('page') ?? '1')
  const pages = pageNumbers({ count, resultsOnPage, hasNext, currentPage: page })
  if (pages.length <= 1) return null

  function hrefFor(target: number) {
    const next = new URLSearchParams(searchParams)
    if (target === 1) next.delete('page')
    else next.set('page', String(target))
    const search = next.toString()
    return search ? `/?${search}` : '/'
  }

  return (
    <nav className="pagination" aria-label="Страницы">
      {pages.map((target) => (
        <Link
          key={target}
          to={hrefFor(target)}
          className={target === page ? 'active' : undefined}
          aria-current={target === page ? 'page' : undefined}
        >
          {target}
        </Link>
      ))}
    </nav>
  )
}
