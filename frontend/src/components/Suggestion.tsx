import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'

import { suggestQuery } from '../api/queries'

/** Подсказка при опечатке: показывается только когда точный поиск ничего не нашёл. */
export default function Suggestion({ query }: { query: string }) {
  const { data } = useQuery(suggestQuery(query))
  if (!data?.suggestion) return null

  return (
    <p className="muted">
      Возможно, вы искали{' '}
      <Link to={`/products/${data.suggestion.slug}`}>{data.suggestion.name}</Link>?
    </p>
  )
}
