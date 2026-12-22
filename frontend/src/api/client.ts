import createClient, { type Middleware } from 'openapi-fetch'

import { tokens } from '../auth/tokens'
import type { components, paths } from './schema'

// Типы взяты из схемы, а не написаны руками: переименование поля в сериализаторе
// ломает сборку фронтенда до того, как это увидит пользователь.
export type Category = components['schemas']['Category']
export type Product = components['schemas']['Product']
export type ProductVariant = components['schemas']['ProductVariant']
export type ProductPage = components['schemas']['PaginatedProductList']
export type Review = components['schemas']['Review']
export type Me = components['schemas']['Me']
export type Cart = components['schemas']['Cart']
export type CartItem = components['schemas']['CartItem']
export type Order = components['schemas']['Order']
export type OrderPage = components['schemas']['PaginatedOrderList']
export type OrderStatus = components['schemas']['OrderStatusEnum']
export type CheckoutRequest = components['schemas']['CheckoutRequest']

export class ApiError extends Error {
  status: number
  /** Ошибки по полям формы: DRF отвечает {"phone": ["Неверный номер"]}. */
  fields: Record<string, string[]>

  constructor(status: number, message: string, fields: Record<string, string[]> = {}) {
    super(message)
    this.status = status
    this.fields = fields
  }
}

// DRF отвечает на ошибки по-разному: {"detail": "..."}, {"поле": ["..."]} или ["..."].
// Приводим все три формы к одной: message — что показать, fields — куда положить.
export function toApiError(response: Response, body: unknown): ApiError {
  if (Array.isArray(body)) return new ApiError(response.status, body.join(' '))
  if (body && typeof body === 'object') {
    const { detail, ...rest } = body as Record<string, unknown>
    const fields = Object.fromEntries(
      Object.entries(rest).map(([name, value]) => [
        name,
        ([] as unknown[]).concat(value as unknown[]).map(String),
      ]),
    )
    const message =
      typeof detail === 'string' ? detail : (Object.values(fields).flat()[0] ?? 'Проверьте данные')
    return new ApiError(response.status, message, fields)
  }
  return new ApiError(response.status, `Сервер ответил ошибкой ${response.status}`)
}

// Модуль не знает про кэш TanStack Query: слой сессии регистрирует сюда функцию
// сброса пользовательских данных, когда обновить токен не удалось.
let onSessionExpired: () => void = () => {}
export function setSessionExpiredHandler(handler: () => void) {
  onSessionExpired = handler
}

let refreshing: Promise<boolean> | null = null

// Одно обновление на всех. При загрузке страницы одновременно уходят me, cart и orders:
// без общей переменной каждый запрос с 401 пошёл бы за своим токеном. `??=` присваивает
// только пустой переменной, поэтому первый запрос запускает обновление, а остальные
// получают тот же Promise; .finally очищает его для следующего раза.
function refreshAccessToken(): Promise<boolean> {
  refreshing ??= (async () => {
    const refresh = tokens.refresh()
    if (!refresh) return false
    const response = await fetch(new URL('/api/auth/token/refresh/', window.location.origin), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh }),
    })
    if (!response.ok) return false
    const pair = (await response.json()) as { access: string; refresh?: string }
    tokens.save(pair)
    return true
  })().finally(() => {
    refreshing = null
  })
  return refreshing
}

// Копии запросов для повтора: тело Request читается один раз, поэтому до отправки
// сохраняем clone() с ещё не прочитанным телом.
const pending = new Map<string, Request>()

const authMiddleware: Middleware = {
  onRequest({ request, id }) {
    const access = tokens.access()
    if (access) request.headers.set('Authorization', `Bearer ${access}`)
    pending.set(id, request.clone())
    return request
  },

  async onResponse({ request, response, id }) {
    const original = pending.get(id)
    pending.delete(id)
    // 401 на самих адресах входа и обновления — это неверный пароль, а не истёкший
    // токен: обновлять нечего.
    if (response.status !== 401 || !original || request.url.includes('/api/auth/token/')) {
      return response
    }
    if (!(await refreshAccessToken())) {
      tokens.clear()
      onSessionExpired()
      // Испорченный токен DRF отвергает даже на открытых адресах, поэтому повторяем
      // запрос без заголовка: каталог ответит и анониму.
      original.headers.delete('Authorization')
      return fetch(original)
    }
    original.headers.set('Authorization', `Bearer ${tokens.access() ?? ''}`)
    return fetch(original)
  },
}

export const api = createClient<paths>({
  baseUrl: window.location.origin,
  // fetch берём в момент запроса, а не при создании клиента: так его подменяет MSW в тестах.
  fetch: (request) => fetch(request),
})
api.use(authMiddleware)
