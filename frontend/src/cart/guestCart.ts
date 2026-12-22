import { useSyncExternalStore } from 'react'

import type { CartItem, Product, ProductVariant } from '../api/client'

// Корзина гостя живёт в localStorage. Цены здесь — снимок на момент добавления:
// после входа корзина переносится на сервер (POST /api/cart/merge/), и считает уже он.
const KEY = 'shop-guest-cart'
const listeners = new Set<() => void>()

// cache — массив в памяти: useSyncExternalStore требует, чтобы getSnapshot возвращал
// тот же объект, пока данные не изменились. Если каждый раз заново разбирать
// localStorage, React получит новый массив и уйдёт в бесконечную перерисовку.
let cache: CartItem[] | null = null

function read(): CartItem[] {
  if (cache === null) {
    try {
      cache = JSON.parse(localStorage.getItem(KEY) ?? '[]') as CartItem[]
    } catch {
      // Испорченное значение в localStorage — не повод оставить покупателя без корзины.
      cache = []
    }
  }
  return cache
}

function write(items: CartItem[]) {
  cache = items
  localStorage.setItem(KEY, JSON.stringify(items))
  listeners.forEach((listener) => listener())
}

function isSameLine(item: CartItem, productId: number, variantId: number | null): boolean {
  return item.product_id === productId && item.variant_id === variantId
}

function withTotal(item: Omit<CartItem, 'total'>): CartItem {
  return { ...item, total: (Number(item.price) * item.quantity).toFixed(2) }
}

export const guestCart = {
  items: read,

  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },

  /** Кладёт товар или его вариант. Количество ограничено остатком — как на сервере. */
  add(product: Product, variant: ProductVariant | null = null, quantity = 1) {
    const variantId = variant?.id ?? null
    const items = read()
    const current = items.find((item) => isSameLine(item, product.id, variantId))?.quantity ?? 0
    // Остаток варианта в схеме необязателен: без числа считаем, что его нет.
    const available = variant ? (variant.stock ?? 0) : (product.stock ?? 0)
    const rest = items.filter((item) => !isSameLine(item, product.id, variantId))
    write([
      ...rest,
      withTotal({
        product_id: product.id,
        name: product.name,
        slug: product.slug,
        image: product.image ?? null,
        stock: available,
        price: variant ? variant.price : product.price,
        quantity: Math.min(current + quantity, available),
        variant_id: variantId,
        variant_name: variant?.name ?? null,
      }),
    ])
  },

  /** Новое количество позиции; 0 (или перебор остатка) убирает строку. */
  setQuantity(productId: number, variantId: number | null, quantity: number) {
    write(
      read()
        .map((item) =>
          isSameLine(item, productId, variantId)
            ? withTotal({ ...item, quantity: Math.min(quantity, item.stock) })
            : item,
        )
        .filter((item) => item.quantity > 0),
    )
  },

  clear() {
    write([])
  },
}

export function useGuestCart(): CartItem[] {
  return useSyncExternalStore(guestCart.subscribe, guestCart.items)
}
