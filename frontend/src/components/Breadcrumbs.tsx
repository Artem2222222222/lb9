import { Link } from 'react-router'

import type { Category } from '../api/client'
import { categoryPath } from '../lib/categoryTree'

export default function Breadcrumbs({
  categories,
  slug,
}: {
  categories: Category[]
  slug: string
}) {
  const path = categoryPath(categories, slug)
  if (path.length === 0) return null

  return (
    <nav className="breadcrumbs" aria-label="Хлебные крошки">
      <Link to="/">Все товары</Link>
      {path.map((category, index) => (
        <span key={category.id}>
          {' / '}
          {index === path.length - 1 ? (
            <span aria-current="page">{category.name}</span>
          ) : (
            <Link to={`/?category=${encodeURIComponent(category.slug)}`}>{category.name}</Link>
          )}
        </span>
      ))}
    </nav>
  )
}
