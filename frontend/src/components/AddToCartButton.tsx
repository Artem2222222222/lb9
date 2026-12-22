import { useState } from 'react'

import type { Product } from '../api/client'
import { useCart } from '../cart/useCart'

/** Кнопка «В корзину». У товара с вариантами сначала выбирают вариант:
 *  без него сервер не знает, чей остаток списывать. */
export default function AddToCartButton({ product }: { product: Product }) {
  const cart = useCart()
  const variants = product.variants.filter((variant) => variant.is_active !== false)
  const [variantId, setVariantId] = useState<number | null>(variants[0]?.id ?? null)
  const variant = variants.find((item) => item.id === variantId) ?? null
  const inCart =
    cart.items.find(
      (item) => item.product_id === product.id && item.variant_id === (variant?.id ?? null),
    )?.quantity ?? 0
  const available = (variant ? (variant.stock ?? 0) : (product.stock ?? 0)) - inCart

  return (
    <div className="add-to-cart">
      {variants.length > 0 && (
        <label>
          Вариант
          <select
            value={variantId ?? ''}
            onChange={(event) => setVariantId(Number(event.target.value))}
          >
            {variants.map((item) => (
              <option key={item.id} value={item.id} disabled={(item.stock ?? 0) === 0}>
                {item.name} — {item.stock ?? 0} шт.
              </option>
            ))}
          </select>
        </label>
      )}
      <button
        type="button"
        disabled={available <= 0}
        onClick={() => cart.add(product, variant)}
      >
        {inCart > 0 ? `В корзине: ${inCart}` : 'В корзину'}
      </button>
    </div>
  )
}
