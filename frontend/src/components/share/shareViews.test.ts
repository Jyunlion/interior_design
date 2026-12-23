import { expect, test } from 'vitest'
import type { ShareView } from '../../api/types.ts'
import { QuoteView, withViewLoaded } from './shareViews.ts'

test('a share is handed to the page only after its view is loaded', async () => {
  const share = { kind: 'quote' } as ShareView
  let loaded = false
  const preload = QuoteView.preload
  QuoteView.preload = async () => {
    await preload()
    loaded = true
  }

  expect(await withViewLoaded(share)).toBe(share)
  expect(loaded).toBe(true)
  QuoteView.preload = preload
})
