import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterAll, afterEach, beforeAll } from 'vitest'

import { server } from './server'

// onUnhandledFrame: 'error' — запрос без обработчика роняет тест, а не «висит» молча.
// В MSW 3 опция называется именно так (в MSW 2 она называлась onUnhandledRequest).
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }))
afterEach(() => {
  server.resetHandlers()
  cleanup()
})
afterAll(() => server.close())
