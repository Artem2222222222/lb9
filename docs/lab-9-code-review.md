# Разбор кода ассистента: хук количества в корзине (часть 8 лабораторной №9)

Ассистента попросили «хук для обновления количества в корзине с оптимистичным обновлением».
Он выдал код ниже. Разбор — 11 проблем и переписанный хук.

```tsx
export function useSetQuantity() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, quantity }: { id: number; quantity: number }) =>
      fetch(`/api/cart/items/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.token}` },
        body: JSON.stringify({ quantity }),
      }).then((r) => r.json()),
    onMutate: ({ id, quantity }) => {
      const cart: any = queryClient.getQueryData(['cart'])
      cart.items.find((item: any) => item.product_id === id).quantity = quantity
      queryClient.setQueryData(['cart'], cart)
    },
    onSuccess: () => {
      queryClient.invalidateQueries(['cart'])
    },
  })
}
```

## Проблемы

1. **Адрес без слеша в конце.** Django на `PATCH /api/cart/items/5` отвечает 500
   (`RuntimeError … APPEND_SLASH`): POST и PATCH нельзя перенаправить, сохранив тело.
2. **`fetch` мимо типизированного клиента.** Обновления токена нет, ответ не типизирован,
   `r.ok` не проверяется: ответ 400 «Товар снят с продажи» станет «успехом»,
   а `r.json()` на пустом теле упадёт.
3. **`localStorage.token` — не наш ключ.** Токен лежит под `shop-access`, и прикладывать
   его руками — дублирование промежуточного слоя клиента.
4. **Нет `cancelQueries` перед записью в кэш.** Уже идущий запрос корзины перезапишет
   оптимистичное значение старыми данными.
5. **Кэш изменён на месте** (`.quantity = …`). TanStack Query сравнивает данные по ссылке,
   поэтому компоненты не перерисуются, а сохранённые для отката данные испорчены.
6. **Нет `onError` с откатом** и не возвращается контекст со старыми данными: при ошибке
   на экране останется неверное число.
7. **`find(...)` без проверки.** Если позиции в кэше нет, в `onMutate` будет `TypeError`,
   и мутация упадёт до запроса.
8. **Количество 0 не убирает строку из кэша.** Сервер строку удалит, а интерфейс покажет
   «0 шт.» до перезапроса.
9. **`invalidateQueries(['cart'])` — синтаксис v4.** В TanStack Query v5 ключ передаётся
   объектом: `invalidateQueries({ queryKey: ['cart'] })`.
10. **Перезапрос только в `onSuccess`.** После ошибки кэш не сверяется с сервером;
    нужен `onSettled`.
11. **`any` дважды** — типы корзины и позиции берутся из схемы (`Cart`, `CartItem`),
    и без `any` опечатка в имени поля не скомпилируется.

## Переписанный хук

В проекте хук стал частью `useCart()` (`frontend/src/cart/useCart.ts`): один мутатор
на количество для гостя и вошедшего, но оптимистичное обновление — только для серверной
корзины. Ключевое место:

```tsx
const quantityMutation = useMutation({
  mutationFn: async ({ productId, variantId, quantity }: QuantityInput) => {
    // Типизированный клиент: слеш в конце адреса, обновление токена, разбор ошибки DRF.
    const { data, error, response } = await api.PATCH('/api/cart/items/{product_id}/', {
      params: { path: { product_id: productId } },
      body: { quantity, variant: variantId },
    })
    if (error) throw toApiError(response, error)   // r.ok проверен клиентом
    return data
  },
  onMutate: async ({ productId, variantId, quantity }) => {
    // 1. Отменяем идущие запросы корзины, иначе они перезапишут оптимистичное значение.
    await queryClient.cancelQueries({ queryKey: cartQuery().queryKey })
    const previous = queryClient.getQueryData<Cart>(cartQuery().queryKey)
    if (previous) {
      // 2. Новый объект, а не правка кэша на месте: сравнение по ссылке, целые данные для отката.
      const items = previous.items
        .map((item) =>
          item.product_id === productId && item.variant_id === variantId
            ? { ...item, quantity, total: (Number(item.price) * quantity).toFixed(2) }
            : item,
        )
        .filter((item) => item.quantity > 0)   // 3. Ноль убирает строку — как на сервере
      queryClient.setQueryData<Cart>(cartQuery().queryKey, {
        items,
        count: sumQuantity(items),
        total: sumTotal(items),
      })
    }
    return { previous }   // 4. Контекст для отката
  },
  onError: (_error, _variables, context) => {
    if (context?.previous) queryClient.setQueryData(cartQuery().queryKey, context.previous)
  },
  // 5. Сверяемся с сервером и после успеха, и после ошибки: он мог ограничить количество остатком.
  onSettled: () => queryClient.invalidateQueries({ queryKey: cartQuery().queryKey }),
})
```

Тип `QuantityInput` и типы `Cart`/`CartItem` взяты из схемы, `any` нет; `find`
заменён на `map`/`filter`, поэтому отсутствие позиции ничего не ломает.
Отдельный тест `frontend/src/api/client.test.ts` проверяет, что два одновременных
запроса с просроченным токеном вызывают одно обновление, а e2e-тест
`frontend/e2e/auth.spec.ts` — что количество меняется раньше ответа сервера
(ответ намеренно задержан на 2 с).
