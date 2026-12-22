/** Пара JWT в localStorage браузера.
 *
 * Компромисс учебного проекта: внедрённый на страницу чужой скрипт (XSS) прочитает
 * оба токена. В промышленной системе refresh держат в cookie с флагом HttpOnly,
 * а access — только в памяти (задание повышенной сложности КТ-2).
 *
 * Модуль намеренно ничего не знает про React и запросы: это единственное место,
 * где хранятся имена ключей, и его читают и клиент API, и слой сессии.
 */

const ACCESS_KEY = 'shop-access'
const REFRESH_KEY = 'shop-refresh'

export type TokenPair = {
  access: string
  refresh?: string
}

export const tokens = {
  access: (): string | null => localStorage.getItem(ACCESS_KEY),
  refresh: (): string | null => localStorage.getItem(REFRESH_KEY),

  save({ access, refresh }: TokenPair) {
    localStorage.setItem(ACCESS_KEY, access)
    // refresh приходит только от входа и от обновления; при «тихом» обновлении
    // сервер может его не вернуть, и старый остаётся рабочим.
    if (refresh) localStorage.setItem(REFRESH_KEY, refresh)
  },

  clear() {
    localStorage.removeItem(ACCESS_KEY)
    localStorage.removeItem(REFRESH_KEY)
  },
}
