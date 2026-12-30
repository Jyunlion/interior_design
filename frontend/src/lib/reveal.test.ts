import { fireEvent } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { stubScreenWidth } from '../test/wideScreen.ts'
import { bringIntoView, glideTo, revealField, revealTabs, revealWhenSettled, startAtTabs, scrollBehavior, tabsOutOfView } from './reveal.ts'

function stubReducedMotion(reduced: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: reduced && query.includes('reduce') }))
}

describe('tabsOutOfView', () => {
  it('reveals tabs pushed into the lower half of the screen', () => {
    expect(tabsOutOfView(690, 844, 56)).toBe(true)
  })

  it('reveals tabs scrolled past, so the new tab starts at the top', () => {
    expect(tabsOutOfView(-400, 844, 56)).toBe(true)
  })

  it('leaves tabs already near the top alone', () => {
    expect(tabsOutOfView(56, 844, 56)).toBe(false)
    expect(tabsOutOfView(300, 844, 56)).toBe(false)
  })
})

describe('bringIntoView', () => {
  it('scrolls only the side column on a wide screen, so the page beside it stays put', () => {
    stubScreenWidth(1280)
    const side = document.createElement('div')
    side.className = 'desk__side'
    const section = document.createElement('section')
    side.append(section)
    side.scrollTo = vi.fn()
    section.scrollIntoView = vi.fn()
    section.getBoundingClientRect = () => ({ top: 500 }) as DOMRect

    bringIntoView(section, 'start', 'auto')

    expect(side.scrollTo).toHaveBeenCalledWith({ top: 488, behavior: 'auto' })
    expect(section.scrollIntoView).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
  })
})

describe('scrollBehavior', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    window.history.replaceState(null, '', '/')
  })

  it('jumps on a page that just opened, so going back at once is not dragged along, and glides once the page is touched', () => {
    stubReducedMotion(false)
    const link = document.createElement('button')
    document.body.append(link)
    link.addEventListener('click', () => window.history.pushState(null, '', '/cases/1?tab=schedule&visit=meet'))
    fireEvent.pointerDown(link)
    expect(scrollBehavior()).toBe('smooth')

    fireEvent.click(link)
    expect(scrollBehavior()).toBe('auto')
    window.history.replaceState(null, '', '/cases/1?tab=schedule')
    expect(scrollBehavior()).toBe('auto')

    fireEvent.pointerDown(document.body)
    expect(scrollBehavior()).toBe('smooth')
    link.remove()
  })

  it('never glides for people who asked for less motion', () => {
    stubReducedMotion(true)
    fireEvent.pointerDown(document.body)
    expect(scrollBehavior()).toBe('auto')
  })
})

describe('glideTo', () => {
  let top = 0
  const target = document.createElement('section')
  target.scrollIntoView = () => {
    top = 2000
  }
  const screen = document.createElement('main')

  function startGlide() {
    top = 100
    screen.append(target)
    document.body.append(screen)
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'setTimeout'] })
    stubReducedMotion(false)
    vi.spyOn(window, 'scrollY', 'get').mockImplementation(() => top)
    vi.stubGlobal('scrollTo', (options: ScrollToOptions) => {
      expect(options.behavior).toBe('instant')
      top = options.top ?? 0
    })
    fireEvent.pointerDown(document.body)
    glideTo(target, { block: 'start' })
    expect(top).toBe(100)
    vi.advanceTimersByTime(150)
    expect(top).toBeGreaterThan(100)
    expect(top).toBeLessThan(2000)
  }

  afterEach(() => {
    screen.remove()
    vi.useRealTimers()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('moves there step by step', () => {
    startGlide()
    vi.advanceTimersByTime(500)
    expect(top).toBe(2000)
  })

  it.each(['popstate', 'wheel', 'touchstart'])('leaves the page where it is from %s on, so going back is not dragged along', (name) => {
    startGlide()
    window.dispatchEvent(new Event(name))
    top = 1100
    vi.advanceTimersByTime(500)
    expect(top).toBe(1100)
  })

  it('stops when its page is gone, so a page that starts at its top stays there', () => {
    startGlide()
    const placed = top
    screen.remove()
    vi.advanceTimersByTime(500)
    expect(top).toBe(placed)
  })

  it('still gets there when only the revealed block is drawn again', () => {
    startGlide()
    target.remove()
    vi.advanceTimersByTime(500)
    expect(top).toBe(2000)
  })

  it('gives way to anything else that scrolls the page', () => {
    startGlide()
    top = 700
    vi.advanceTimersByTime(500)
    expect(top).toBe(700)
  })

  it('still gets there when content that finishes loading shifts the page a little', () => {
    const height = vi.spyOn(document.documentElement, 'scrollHeight', 'get').mockReturnValue(3000)
    startGlide()
    height.mockReturnValue(3024)
    top += 24
    vi.advanceTimersByTime(1000)
    expect(top).toBe(2000)
  })

  it('jumps on a page that just opened', () => {
    startGlide()
    vi.advanceTimersByTime(500)
    top = 100
    window.history.pushState(null, '', '/cases/9')
    glideTo(target, { block: 'start' })
    expect(top).toBe(2000)
    window.history.replaceState(null, '', '/')
  })
})

describe('revealField', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('scrolls the field to the middle of the screen and focuses it', () => {
    stubReducedMotion(false)
    const input = document.createElement('input')
    document.body.append(input)
    const scroll = vi.fn()
    input.scrollIntoView = scroll

    fireEvent.pointerDown(document.body)
    revealField(input)

    expect(scroll).toHaveBeenCalledWith({ block: 'center', behavior: 'auto' })
    expect(document.activeElement).toBe(input)
    input.remove()
  })

  it('jumps without animation when the user prefers reduced motion', () => {
    stubReducedMotion(true)
    const input = document.createElement('input')
    const scroll = vi.fn()
    input.scrollIntoView = scroll

    revealField(input)

    expect(scroll).toHaveBeenCalledWith({ block: 'center', behavior: 'auto' })
  })
})

describe('revealField when the animation is cut short', () => {
  function revealAt(top: number) {
    vi.useFakeTimers()
    stubReducedMotion(false)
    const input = document.createElement('input')
    document.body.append(input)
    const scroll = vi.fn()
    input.scrollIntoView = scroll
    input.getBoundingClientRect = () => ({ top, bottom: top + 40 }) as DOMRect
    revealField(input)
    return scroll
  }

  afterEach(() => {
    document.body.replaceChildren()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('jumps to a field that is still off screen', () => {
    const scroll = revealAt(-900)
    vi.advanceTimersByTime(1000)
    expect(scroll).toHaveBeenLastCalledWith({ block: 'center', behavior: 'auto' })
    expect(scroll).toHaveBeenCalledTimes(2)
  })

  it('leaves a field that is on screen alone', () => {
    const scroll = revealAt(300)
    vi.advanceTimersByTime(1000)
    expect(scroll).toHaveBeenCalledTimes(1)
  })

  it('does not pull the page back once the user scrolls', () => {
    const scroll = revealAt(-900)
    window.dispatchEvent(new Event('touchstart'))
    vi.advanceTimersByTime(1000)
    expect(scroll).toHaveBeenCalledTimes(1)
  })
})

describe('revealTabs', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('scrolls only when the tab bar is out of view', () => {
    stubReducedMotion(false)
    const anchor = document.createElement('div')
    const scroll = vi.fn()
    anchor.scrollIntoView = scroll
    let top = 120
    anchor.getBoundingClientRect = () => ({ top }) as DOMRect

    revealTabs(anchor)
    expect(scroll).not.toHaveBeenCalled()

    top = window.innerHeight - 100
    fireEvent.pointerDown(document.body)
    revealTabs(anchor)
    expect(scroll).toHaveBeenCalledWith({ block: 'start', behavior: 'auto' })
  })
})

describe('startAtTabs', () => {
  it('jumps to the tab bar at once and lets nothing that loads later push the page along until a touch', () => {
    stubReducedMotion(false)
    fireEvent.pointerDown(document.body)
    const anchor = document.createElement('div')
    const scroll = vi.fn()
    anchor.scrollIntoView = scroll
    let top = -400
    anchor.getBoundingClientRect = () => ({ top }) as DOMRect
    const pushed = () => document.documentElement.style.getPropertyValue('overflow-anchor')

    startAtTabs(anchor)
    expect(scroll).toHaveBeenCalledExactlyOnceWith({ block: 'start', behavior: 'auto' })
    expect(pushed()).toBe('none')
    fireEvent.touchStart(document.body)
    expect(pushed()).toBe('')

    top = 120
    startAtTabs(anchor)
    expect(scroll).toHaveBeenCalledOnce()
    fireEvent.wheel(document.body)
    vi.unstubAllGlobals()
  })
})

describe('revealWhenSettled', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
    Reflect.deleteProperty(document.body, 'scrollHeight')
  })

  function setup() {
    stubReducedMotion(true)
    let notify = () => undefined as void
    const disconnect = vi.fn()
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          notify = callback
        }
        observe() {}
        disconnect = disconnect
      },
    )
    let height = 1000
    Object.defineProperty(document.body, 'scrollHeight', { configurable: true, get: () => height })
    const element = document.createElement('section')
    const scrollIntoView = vi.fn()
    element.scrollIntoView = scrollIntoView
    return { element, scrollIntoView, disconnect, grow: (next: number) => { height = next; notify() } }
  }

  it('scrolls again when content above loads and pushes the block down', () => {
    vi.useFakeTimers()
    const { element, scrollIntoView, grow } = setup()
    revealWhenSettled(element)
    expect(scrollIntoView).toHaveBeenCalledTimes(1)
    grow(1000)
    expect(scrollIntoView).toHaveBeenCalledTimes(1)
    grow(5000)
    expect(scrollIntoView).toHaveBeenCalledTimes(2)
    expect(scrollIntoView).toHaveBeenLastCalledWith({ block: 'start', behavior: 'auto' })
  })

  it('jumps back when going back in history cut the animation short, unless the user scrolls', () => {
    vi.useFakeTimers()
    const { element, scrollIntoView } = setup()
    document.body.append(element)
    element.getBoundingClientRect = () => ({ top: 2000, bottom: 2100 }) as DOMRect
    revealWhenSettled(element)
    vi.advanceTimersByTime(1000)
    expect(scrollIntoView).toHaveBeenCalledTimes(2)

    revealWhenSettled(element)
    window.dispatchEvent(new Event('touchstart'))
    vi.advanceTimersByTime(1000)
    expect(scrollIntoView).toHaveBeenCalledTimes(3)
    element.remove()
  })

  it('follows only the last thing revealed', () => {
    const { element, disconnect } = setup()
    revealWhenSettled(element)
    revealWhenSettled(document.createElement('section'))
    expect(disconnect).toHaveBeenCalledTimes(1)
  })

  it('stops following once the user touches the page or the time runs out', () => {
    vi.useFakeTimers()
    const touched = setup()
    revealWhenSettled(touched.element)
    window.dispatchEvent(new Event('touchstart'))
    expect(touched.disconnect).toHaveBeenCalled()

    const idle = setup()
    revealWhenSettled(idle.element, 3000)
    vi.advanceTimersByTime(3000)
    expect(idle.disconnect).toHaveBeenCalled()
  })
})
