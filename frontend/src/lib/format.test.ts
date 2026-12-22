import { expect, test } from 'vitest'

import { formatPrice } from './format'

test('цена-строка показывается без копеек', () => {
  // DRF отдаёт Decimal строкой, поэтому в formatPrice приходит именно строка.
  expect(formatPrice('1290.00').replace(/\u00a0/g, ' ')).toBe('1 290 ₽')
})
