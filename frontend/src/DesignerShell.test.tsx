import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const realPages = await vi.importActual<typeof import('./DesignerApp.tsx')>('./DesignerApp.tsx')
let deliverPages: () => void

beforeEach(() => {
  vi.resetModules()
  const delivery = new Promise<void>((resolve) => {
    deliverPages = resolve
  })
  vi.doMock('./DesignerApp.tsx', async () => {
    await delivery
    return { ...realPages, preloadDesignerPages: () => Promise.resolve() }
  })
  vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => Promise.resolve(Response.json(String(input).endsWith('/auth/me') ? { authenticated: true } : []))))
})

afterEach(() => {
  vi.doUnmock('./DesignerApp.tsx')
  vi.resetModules()
  vi.unstubAllGlobals()
  window.history.pushState({}, '', '/')
})

it('waits for the other pages when one is opened before they arrive, then shows it', async () => {
  window.history.pushState({}, '', '/feedback')
  const { default: App } = await import('./App.tsx')
  render(<App />)
  expect((await screen.findAllByText('載入中…')).length).toBeGreaterThan(0)
  expect(screen.queryByRole('heading', { name: '業主回饋' })).not.toBeInTheDocument()
  await act(async () => deliverPages())
  expect(await screen.findByRole('heading', { name: '業主回饋' })).toBeInTheDocument()
})

it('shows the home page without waiting for the other pages', async () => {
  const { default: App } = await import('./App.tsx')
  render(<App />)
  expect(await screen.findByRole('heading', { level: 1, name: '案件' })).toBeInTheDocument()
})
