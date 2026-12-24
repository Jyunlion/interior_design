import { act } from '@testing-library/react'
import { vi } from 'vitest'

export function stubScreenWidth(initial: number): (width: number) => void {
  const listeners = new Set<() => void>()
  let width = initial
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches() {
      const least = /min-width: (\d+)px/.exec(query)
      return least !== null && width >= Number(least[1])
    },
    addEventListener: (_: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
  }))
  return (next) =>
    act(() => {
      width = next
      listeners.forEach((listener) => listener())
    })
}
