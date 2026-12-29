import { afterEach, expect, it, vi } from 'vitest'
import { inOrder } from './inOrder.ts'
import type { ShareView } from './types.ts'

const view = (name: string) => ({ kind: 'crew', case: { name, address: '', clientName: '' } }) as ShareView

afterEach(() => vi.unstubAllGlobals())

it('reads the page again when an earlier answer arrives after a later one, instead of showing what is no longer true', async () => {
  const fetched = vi.fn(() => Promise.resolve(new Response(JSON.stringify(view('最新')), { status: 200, headers: { 'Content-Type': 'application/json' } })))
  vi.stubGlobal('fetch', fetched)
  let confirmed: (answer: ShareView) => void = () => undefined
  const slow = inOrder('t', () => new Promise((resolve) => { confirmed = resolve }))
  expect((await inOrder('t', () => Promise.resolve(view('後來的'))) ).case.name).toBe('後來的')
  expect(fetched).not.toHaveBeenCalled()
  confirmed(view('先送的'))
  expect((await slow).case.name).toBe('最新')
})
