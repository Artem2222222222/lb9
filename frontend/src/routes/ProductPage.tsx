import { useQuery, useSuspenseQuery } from '@tanstack/react-query'
import { Link, useParams } from 'react-router'

import { categoriesQuery, productQuery } from '../api/queries'
import { meQuery } from '../auth/session'
import AddToCartButton from '../components/AddToCartButton'
import Breadcrumbs from '../components/Breadcrumbs'
import ReviewForm from '../components/ReviewForm'
import Reviews from '../components/Reviews'
import { formatPrice } from '../lib/format'

export default function ProductPage() {
  const { slug } = useParams() as { slug: string }
  const { data: product } = useSuspenseQuery(productQuery(slug))
  // Категории уже прогреты загрузчиком корневого маршрута, поэтому дополнительный
  // запрос не уходит — данные берутся из кэша.
  const { data: categories } = useQuery(categoriesQuery())
  const { data: me } = useQuery(meQuery())

  return (
    <article className="details">
      {categories && <Breadcrumbs categories={categories} slug={product.category.slug} />}
      <Link to={`/?category=${product.category.slug}`}>← {product.category.name}</Link>
      <h1>{product.name}</h1>
      <img className="product-image" src={product.image ?? '/no-image.svg'} alt={product.name} />
      <p className="muted">Артикул {product.sku}</p>
      <p className="price">
        {formatPrice(product.price)}
        {product.old_price && <s className="old-price">{formatPrice(product.old_price)}</s>}
      </p>
      <p className={product.in_stock ? 'muted' : 'error'}>
        {product.in_stock ? `В наличии: ${product.stock} шт.` : 'Нет в наличии'}
      </p>
      <AddToCartButton product={product} />
      <p>{product.description}</p>
      <h2>Отзывы ({product.reviews_count})</h2>
      {me ? (
        <ReviewForm slug={slug} />
      ) : (
        <p className="muted">
          <Link to={`/login?next=${encodeURIComponent(`/products/${slug}`)}`}>Войдите</Link>, чтобы
          оставить отзыв.
        </p>
      )}
      <Reviews slug={slug} />
    </article>
  )
}
