import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterAll, afterEach, vi } from 'vitest'
import './lazyModules.ts'

vi.resetModules()
const { forgetSharedRequests } = await import('../api/request.ts')

const browserFrameMs = 100
const realSetTimeout = globalThis.setTimeout
const realUseRealTimers = vi.useRealTimers
const waitingTimers = new Set<ReturnType<typeof setTimeout>>()

const trackedSetTimeout = (callback: (...values: unknown[]) => void, ms = 0, ...values: unknown[]) => {
  const timer = realSetTimeout(() => {
    waitingTimers.delete(timer)
    callback(...values)
  }, ms)
  if (ms > browserFrameMs) {
    waitingTimers.add(timer)
  }
  return timer
}
globalThis.setTimeout = Object.assign(trackedSetTimeout, realSetTimeout) as typeof setTimeout

vi.useRealTimers = () => {
  if (vi.isFakeTimers()) {
    vi.runOnlyPendingTimers()
  }
  return realUseRealTimers.call(vi)
}

Reflect.deleteProperty(window, 'matchMedia')

HTMLCanvasElement.prototype.getContext = (() => null) as typeof HTMLCanvasElement.prototype.getContext

afterEach(async () => {
  cleanup()
  forgetSharedRequests()
  await new Promise((done) => realSetTimeout(done, 0))
  waitingTimers.forEach((timer) => clearTimeout(timer))
  waitingTimers.clear()
  localStorage.clear()
  sessionStorage.clear()
  document.title = ''
  window.history.replaceState(null, '')
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
  Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView')
})

afterAll(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  globalThis.setTimeout = realSetTimeout
  vi.useRealTimers = realUseRealTimers
})
