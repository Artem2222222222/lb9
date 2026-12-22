const priceFormat = new Intl.NumberFormat('ru-RU', {
  style: 'currency',
  currency: 'RUB',
  maximumFractionDigits: 0,
})

// DRF отдаёт Decimal строкой ("1390.00"): число нужно только для показа,
// считает деньги сервер.
export function formatPrice(value: string): string {
  return priceFormat.format(Number(value))
}

const dateFormat = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeStyle: 'short' })

/** Дата заказа и записи журнала: время покупателю важно, поэтому показываем и его. */
export function formatDate(value: string): string {
  return dateFormat.format(new Date(value))
}
