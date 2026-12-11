import { afterEach, describe, expect, it, vi } from 'vitest'
import { revealField, revealTabs, tabsOutOfView } from './reveal.ts'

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

    revealField(input)

    expect(scroll).toHaveBeenCalledWith({ block: 'center', behavior: 'smooth' })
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
    revealTabs(anchor)
    expect(scroll).toHaveBeenCalledWith({ block: 'start', behavior: 'smooth' })
  })
})
