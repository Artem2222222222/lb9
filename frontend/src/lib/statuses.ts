import type { OrderStatus } from '../api/client'

// Record<OrderStatus, string>: если в модели появится новый статус и типы перегенерируют,
// TypeScript потребует добавить для него подпись.
export const statusLabels: Record<OrderStatus, string> = {
  new: 'Новый',
  paid: 'Оплачен',
  confirmed: 'Подтверждён',
  shipped: 'Передан в доставку',
  delivered: 'Доставлен',
  cancelled: 'Отменён',
}

// Подписи кнопок переходов: ключ — статус, в который переходит заказ.
export const transitionLabels: Record<OrderStatus, string> = {
  new: 'Вернуть в новые',
  paid: 'Оплатить',
  confirmed: 'Подтвердить',
  shipped: 'Передать в доставку',
  delivered: 'Отметить доставленным',
  cancelled: 'Отменить',
}
