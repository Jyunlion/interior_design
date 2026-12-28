import { renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { LeftOutItem, QuoteUsualItems, UsualItem } from '../api/types.ts'
import { blankItem, type DraftItem } from './items.ts'
import { useMissingItems } from './useMissingItems.ts'
import { quotesApi } from '../api/quotes.ts'

const cleaning: UsualItem = { key: '細清', trade: '清潔', name: '細清', unit: '坪', quotes: 7, lastUnitPrice: 300 }

const noneLeftOut: LeftOutItem[] = []

function usualCountingChecks() {
  let checks = 0
  const usual: QuoteUsualItems = {
    quotes: 8,
    sameHouseType: false,
    trades: [{ key: '清潔', trade: '清潔', quotes: 7, top: cleaning }],
    get items() {
      checks++
      return [cleaning]
    },
    unneeded: [],
  }
  return { usual, checks: () => checks }
}

describe('useMissingItems', () => {
  afterEach(() => vi.restoreAllMocks())

  it('checks again when the work changes, not when a price or quantity is typed', async () => {
    const { usual, checks } = usualCountingChecks()
    vi.spyOn(quotesApi, 'quoteUsualItems').mockResolvedValue(usual)
    const paint: DraftItem = { ...blankItem('油漆'), name: '乳膠漆' }
    const { result, rerender } = renderHook(({ drafts }) => useMissingItems(1, drafts, noneLeftOut), { initialProps: { drafts: [paint] } })
    await waitFor(() => expect(result.current.main).toHaveLength(1))
    const before = checks()

    for (const unitPrice of ['1', '12', '120']) {
      rerender({ drafts: [{ ...paint, unitPrice, quantity: unitPrice }] })
    }
    expect(checks()).toBe(before)
    expect(result.current.main).toHaveLength(1)

    rerender({ drafts: [paint, { ...blankItem('清潔'), name: '細清' }] })
    expect(checks()).toBeGreaterThan(before)
    expect(result.current.main).toHaveLength(0)
  })

  it('does not count what was just left out of the quote', async () => {
    vi.spyOn(quotesApi, 'quoteUsualItems').mockResolvedValue(usualCountingChecks().usual)
    const drafts = [{ ...blankItem('油漆'), name: '乳膠漆' }]
    const { result, rerender } = renderHook(({ leftOut }) => useMissingItems(1, drafts, leftOut), { initialProps: { leftOut: noneLeftOut } })
    await waitFor(() => expect(result.current.main).toHaveLength(1))
    rerender({ leftOut: [{ trade: '清潔', name: '細清', space: '', how: 'drop', left: 0, line: '', pending: false }] })
    expect(result.current.needed).toEqual([])
  })
})
