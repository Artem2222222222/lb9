import { expect, test } from '@playwright/test'

import { DEMO, loginAs } from './helpers.ts'

// Эти тесты идут против настоящего Django и базы: они ловят ошибки «на стыках» —
// прокси, CSRF, права, миграции, — которых не видит ни один тест с MSW.
test('гость собирает корзину, входит и оформляет заказ', async ({ page }) => {
  await page.goto('/?in_stock=true')
  const card = page.locator('.card').first()
  const name = await card.locator('h2').innerText()
  await card.getByRole('button', { name: 'В корзину' }).first().click()
  await expect(page.getByRole('link', { name: /Корзина: 1 шт\./ })).toBeVisible()

  await page.getByRole('link', { name: /Корзина/ }).click()
  await page.getByRole('link', { name: 'Оформить заказ' }).click()
  // Защита в загрузчике: гостя отправляют на вход с адресом возврата.
  await expect(page).toHaveURL(/\/login\?next=%2Fcheckout/)

  await page.getByLabel('Имя пользователя').fill(DEMO.buyer.username)
  await page.getByLabel('Пароль').fill(DEMO.buyer.password)
  await page.getByRole('button', { name: 'Войти' }).click()
  await expect(page).toHaveURL('/checkout')

  // Гостевая корзина переехала на сервер: в шапке тот же товар.
  await page.getByLabel('Получатель').fill('Анна Смирнова')
  await page.getByLabel('Телефон').fill('+7 913 123-45-67')
  await page.getByRole('button', { name: 'Подтвердить заказ' }).click()

  await expect(page.getByText('Заказ оформлен. Спасибо!')).toBeVisible()
  await expect(page.getByRole('cell', { name })).toBeVisible()
})

test('менеджер отменяет заказ через своё модальное окно с причиной', async ({ page }) => {
  await loginAs(page, DEMO.manager.username, DEMO.manager.password, '/manager/orders?status=new')
  const row = page.locator('.table tr').first()
  const number = await row.locator('td').first().innerText()

  // Переходы взяты из allowed_transitions: у нового заказа это только отмена.
  const cancelButton = row.getByRole('button', { name: 'Отменить' })
  await cancelButton.click()

  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  // Причина обязательна — и в окне, и на сервере.
  await dialog.getByRole('button', { name: 'Подтвердить' }).click()
  await expect(dialog.getByRole('alert')).toHaveText('Укажите причину отмены заказа.')

  await dialog.getByLabel(/Комментарий/).fill('Клиент передумал')
  await dialog.getByRole('button', { name: 'Подтвердить' }).click()
  await expect(dialog).toBeHidden()

  await page.getByLabel('Статус').selectOption('cancelled')
  await expect(page.locator('.table tr', { hasText: number })).toContainText('Отменён')
})

test('покупатель не попадает в раздел менеджера', async ({ page }) => {
  await loginAs(page, DEMO.buyer.username, DEMO.buyer.password)
  await page.goto('/manager/orders')
  await expect(page.getByRole('heading', { name: 'Нет доступа' })).toBeVisible()
})
