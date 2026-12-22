import { expect, type Page } from '@playwright/test'

// В tsconfig.node.json у e2e включён режим nodenext, поэтому относительные
// импорты пишутся с расширением.
export async function loginAs(page: Page, username: string, password: string, next = '/') {
  await page.goto(`/login?next=${encodeURIComponent(next)}`)
  await page.getByLabel('Имя пользователя').fill(username)
  await page.getByLabel('Пароль').fill(password)
  await page.getByRole('button', { name: 'Войти' }).click()
  // Кнопка «Выйти» есть только у вошедшего: это и есть признак успешного входа.
  await expect(page.getByRole('button', { name: 'Выйти' })).toBeVisible()
}

/** Покупатель и менеджер — демо-пользователи стенда разработки. */
export const DEMO = {
  buyer: { username: 'buyer', password: 'buyer12345' },
  manager: { username: 'manager', password: 'manager12345' },
}
