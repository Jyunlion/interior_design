import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { keepPlaceOnRotation } from './keepPlace.ts'

const startWidth = window.innerWidth
let stop: () => void
let tops: Map<Element, number>
let scrollBy: ReturnType<typeof vi.fn<(options: ScrollToOptions) => void>>

function resizeTo(width: number) {
  Object.defineProperty(window, 'innerWidth', { value: width, configurable: true, writable: true })
  window.dispatchEvent(new Event('resize'))
}

beforeEach(() => {
  vi.useFakeTimers()
  document.body.innerHTML = '<main class="page"><p id="row">第三期</p><input id="field"><div aria-modal="true"><input id="inside"></div></main>'
  tops = new Map([...document.querySelectorAll('*')].map((element) => [element, 300]))
  vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList)
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    return { top: tops.get(this) ?? 0 } as DOMRect
  })
  Object.defineProperty(document, 'elementsFromPoint', { value: () => [document.querySelector('#row')!, document.querySelector('main')!], configurable: true })
  scrollBy = vi.fn<(options: ScrollToOptions) => void>()
  vi.stubGlobal('scrollBy', scrollBy)
  vi.stubGlobal('scrollY', 900)
  stop = keepPlaceOnRotation()
  vi.advanceTimersByTime(300)
})

afterEach(() => {
  stop()
  Reflect.deleteProperty(document, 'elementsFromPoint')
  Object.defineProperty(window, 'innerWidth', { value: startWidth, configurable: true, writable: true })
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

test('turning the screen brings back the row that was being read', () => {
  tops.set(document.querySelector('#row')!, 1100)
  resizeTo(1180)
  vi.advanceTimersByTime(100)
  expect(scrollBy).toHaveBeenCalledWith({ top: 800, behavior: 'instant' })
})

test('the field being typed in stays where it was', () => {
  const field = document.querySelector<HTMLInputElement>('#field')!
  field.focus()
  vi.advanceTimersByTime(300)
  tops.set(field, 20)
  resizeTo(1180)
  vi.advanceTimersByTime(100)
  expect(scrollBy).toHaveBeenCalledWith({ top: -280, behavior: 'instant' })
})

test('a change of height only, such as the keyboard, moves nothing', () => {
  tops.set(document.querySelector('#row')!, 1100)
  window.dispatchEvent(new Event('resize'))
  vi.advanceTimersByTime(1000)
  expect(scrollBy).not.toHaveBeenCalled()
})

test('the top of a page stays the top', () => {
  vi.stubGlobal('scrollY', 0)
  window.dispatchEvent(new Event('scroll'))
  vi.advanceTimersByTime(300)
  resizeTo(1180)
  vi.advanceTimersByTime(1000)
  expect(scrollBy).not.toHaveBeenCalled()
})
