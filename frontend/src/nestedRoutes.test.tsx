import { render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import App from './App.tsx'
import { loadLaterPages } from './laterPages.ts'

await loadLaterPages()

const sources = import.meta.glob<string>(['./**/*.tsx', '!./**/*.test.tsx'], { query: '?raw', import: 'default', eager: true })
const filesWithRoutes = Object.keys(sources).filter((file) => sources[file].includes('<Routes'))
const nestedBases = Object.values(sources).flatMap((source) => [...source.matchAll(/<Route path="(\/(?!s\/)[^"]+)\/\*"/g)].map(([, base]) => base))

afterEach(() => {
  vi.unstubAllGlobals()
  window.history.pushState({}, '', '/')
})

it('finds the nested routes it checks', () => {
  expect(nestedBases).toContain('/cases/:caseId/spots')
  expect(filesWithRoutes.length).toBeGreaterThan(1)
})

it.each(filesWithRoutes)('%s answers paths that match nothing', (file) => {
  const groups = sources[file].match(/<Routes[\s>]/g) ?? []
  const fallbacks = sources[file].match(/<Route path="\*"/g) ?? []
  expect(fallbacks).toHaveLength(groups.length)
})

it.each(nestedBases)('%s shows the not-found page for an unknown path below it', async (base) => {
  window.history.pushState({}, '', `${base.replace(/:\w+/g, '1')}/zzz/zzz/zzz`)
  vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => Promise.resolve(new Response(JSON.stringify(String(input).endsWith('/auth/me') ? { authenticated: true } : []), { status: 200, headers: { 'Content-Type': 'application/json' } }))))
  render(<App />)
  expect(await screen.findByRole('heading', { name: '找不到這個頁面' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: '回首頁' })).toHaveAttribute('href', '/')
})
