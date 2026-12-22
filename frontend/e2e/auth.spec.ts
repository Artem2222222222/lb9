import { expect, test } from '@playwright/test'

import { DEMO, loginAs } from './helpers.ts'

test('просроченный access обновляется, и страница продолжает работать', async ({ page }) => {
  await loginAs(page, DEMO.buyer.username, DEMO.buyer.password)

  // Ломаем access, оставляя рабочий refresh: так выглядит истёкший токен.
  await page.evaluate(() => localStorage.setItem('shop-access', 'broken'))
  let refreshes = 0
  page.on('request', (request) => {
    if (request.url().includes('/api/auth/token/refresh/')) refreshes += 1
  })
  await page.goto('/orders')

  // Загрузчик дождался me: покупатель остался вошедшим, а не выброшен на вход.
  await expect(page.getByRole('button', { name: 'Выйти' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Мои заказы' })).toBeVisible()
  expect(refreshes).toBeGreaterThan(0)
  // Токен заменён на новый: промежуточный слой клиента обновил его сам.
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('shop-access')))
    .not.toBe('broken')
})

test('испорченная пара токенов возвращает гостя на вход с адресом возврата', async ({ page }) => {
  await loginAs(page, DEMO.buyer.username, DEMO.buyer.password)
  await page.evaluate(() => {
    localStorage.setItem('shop-access', 'broken')
    localStorage.setItem('shop-refresh', 'broken')
  })
  await page.goto('/orders')

  await expect(page).toHaveURL(/\/login\?next=%2Forders/)
  await expect(page.getByRole('heading', { name: 'Вход' })).toBeVisible()
})

test('корзина вошедшего меняется оптимистично, не дожидаясь ответа', async ({ page }) => {
  await loginAs(page, DEMO.buyer.username, DEMO.buyer.password)
  await page.goto('/?in_stock=true')
  const card = page.locator('.card').first()
  const name = await card.locator('h2').innerText()
  await card.getByRole('button', { name: 'В корзину' }).first().click()
  await page.getByRole('link', { name: /Корзина/ }).click()

  const row = page.locator('.table tr', { hasText: name })
  const quantity = row.locator('td.qty span')
  const before = Number(await quantity.innerText())
  const plus = row.getByRole('button', { name: /Добавить одну штуку/ })
  test.skip(await plus.isDisabled(), 'на складе больше нет этого товара')

  // Задерживаем ответ сервера: если число изменилось раньше, значит оптимистичное
  // обновление работает, а не «кнопка подождала сервер».
  await page.route('**/api/cart/items/**', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 2000))
    await route.continue()
  })
  await plus.click()

  await expect(quantity).toHaveText(String(before + 1), { timeout: 1500 })
})
