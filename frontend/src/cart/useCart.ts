import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import {
  api,
  toApiError,
  type Cart,
  type CartItem,
  type Product,
  type ProductVariant,
} from '../api/client'
import { meQuery } from '../auth/session'
import { guestCart, useGuestCart } from './guestCart'

export const cartQuery = () =>
  queryOptions({
    queryKey: ['cart'],
    queryFn: async () => {
      const { data, error, response } = await api.GET('/api/cart/')
      if (error) throw toApiError(response, error)
      return data
    },
  })

/** Одинаковый интерфейс корзины для гостя и вошедшего: компонентам всё равно, чья она. */
export type CartState = {
  items: CartItem[]
  count: number
  total: string
  isGuest: boolean
  add: (product: Product, variant?: ProductVariant | null) => void
  setQuantity: (productId: number, variantId: number | null, quantity: number) => void
  error: Error | null
}

type QuantityInput = {
  productId: number
  variantId: number | null
  quantity: number
}

function sumQuantity(items: CartItem[]): number {
  return items.reduce((sum, item) => sum + item.quantity, 0)
}

function sumTotal(items: CartItem[]): string {
  return items.reduce((sum, item) => sum + Number(item.total), 0).toFixed(2)
}

export function useCart(): CartState {
  const queryClient = useQueryClient()
  const { data: me } = useQuery(meQuery())
  const isGuest = !me
  const guestItems = useGuestCart()
  const server = useQuery({ ...cartQuery(), enabled: !isGuest })

  const addMutation = useMutation({
    mutationFn: async ({
      product,
      variant,
    }: {
      product: Product
      variant: ProductVariant | null
    }) => {
      const { data, error, response } = await api.POST('/api/cart/items/', {
        body: { product: product.id, quantity: 1, variant: variant?.id ?? null },
      })
      if (error) throw toApiError(response, error)
      return data
    },
    onSuccess: (cart) => queryClient.setQueryData(cartQuery().queryKey, cart),
  })

  const quantityMutation = useMutation({
    mutationFn: async ({ productId, variantId, quantity }: QuantityInput) => {
      const { data, error, response } = await api.PATCH('/api/cart/items/{product_id}/', {
        params: { path: { product_id: productId } },
        body: { quantity, variant: variantId },
      })
      if (error) throw toApiError(response, error)
      return data
    },
    // Оптимистичное обновление: количество меняется сразу, а запрос уходит следом.
    // onMutate — отменяем текущие запросы корзины, запоминаем старые данные и пишем новые;
    // onError — возвращаем запомненное; onSettled — сверяемся с сервером, который
    // мог ограничить количество остатком.
    onMutate: async ({ productId, variantId, quantity }) => {
      await queryClient.cancelQueries({ queryKey: cartQuery().queryKey })
      const previous = queryClient.getQueryData<Cart>(cartQuery().queryKey)
      if (previous) {
        // Новый объект, а не правка кэша на месте: TanStack Query сравнивает по ссылке,
        // и при мутации исходных данных компоненты не перерисовались бы, а данные для
        // отката были бы испорчены.
        const items = previous.items
          .map((item) =>
            item.product_id === productId && item.variant_id === variantId
              ? { ...item, quantity, total: (Number(item.price) * quantity).toFixed(2) }
              : item,
          )
          .filter((item) => item.quantity > 0)
        queryClient.setQueryData<Cart>(cartQuery().queryKey, {
          items,
          count: sumQuantity(items),
          total: sumTotal(items),
        })
      }
      return { previous }
    },
    onError: (_error, _variables, context) => {
      if (context?.previous) queryClient.setQueryData(cartQuery().queryKey, context.previous)
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: cartQuery().queryKey }),
  })

  if (isGuest) {
    return {
      items: guestItems,
      count: sumQuantity(guestItems),
      total: sumTotal(guestItems),
      isGuest,
      add: (product, variant = null) => guestCart.add(product, variant),
      setQuantity: (productId, variantId, quantity) =>
        guestCart.setQuantity(productId, variantId, quantity),
      error: null,
    }
  }

  const items = server.data?.items ?? []
  return {
    items,
    count: server.data?.count ?? sumQuantity(items),
    total: server.data?.total ?? sumTotal(items),
    isGuest,
    add: (product, variant = null) => addMutation.mutate({ product, variant }),
    setQuantity: (productId, variantId, quantity) =>
      quantityMutation.mutate({ productId, variantId, quantity }),
    error: addMutation.error ?? quantityMutation.error,
  }
}
