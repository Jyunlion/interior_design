import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CatalogItem, CatalogPriceAdjustInput, CatalogPriceAdjustResult } from '../api/types.ts'
import CatalogPage from '../pages/CatalogPage.tsx'

const items: CatalogItem[] = [
  { id: 1, trade: '木作', name: '平釘天花板', unit: '坪', unitPrice: 3800, brandModel: '', unitCost: 2500, useCount: 3 },
  { id: 2, trade: '油漆', name: '乳膠漆', unit: '坪', unitPrice: 1200, brandModel: '', unitCost: 0, useCount: 1 },
]

function result(input: CatalogPriceAdjustInput): CatalogPriceAdjustResult {
  const chosen = input.value === 0 ? [] : items.filter((item) => input.trades.length === 0 || input.trades.includes(item.trade))
  return {
    trades: ['木作', '油漆'],
    changes: chosen.map((item) => ({ ...item, oldPrice: item.unitPrice, newPrice: item.unitPrice + 190, oldCost: item.unitCost, newCost: item.unitCost, clamped: false })),
    clamped: 0,
  }
}

function json(body: unknown) {
  return Promise.resolve(new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }))
}

describe('CatalogPriceAdjust', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('previews by trade before applying in one request', async () => {
    const applied: CatalogPriceAdjustInput[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (url.endsWith('/catalog/price-adjust/preview')) {
          return json(result(JSON.parse(String(init?.body))))
        }
        if (url.endsWith('/catalog/price-adjust')) {
          const body = JSON.parse(String(init?.body))
          applied.push(body)
          return json(result(body))
        }
        return json(url.includes('/catalog') ? items : [])
      }),
    )
    render(
      <MemoryRouter>
        <CatalogPage />
      </MemoryRouter>,
    )
    fireEvent.click(await screen.findByRole('button', { name: '批次調價' }))
    const panel = screen.getByRole('region', { name: '批次調價' })
    fireEvent.click(await within(panel).findByRole('button', { name: '木作' }))
    fireEvent.change(within(panel).getByLabelText(/調整幅度/), { target: { value: '5' } })
    fireEvent.click(within(panel).getByRole('checkbox', { name: '成本單價也一起調' }))
    expect(await within(panel).findByText('1 項會調整')).toBeTruthy()
    expect(within(panel).getByText(/3,800 → NT\$ 3,990/)).toBeTruthy()
    expect(applied).toHaveLength(0)

    fireEvent.click(within(panel).getByRole('button', { name: '確定調整 1 項' }))
    await waitFor(() => expect(applied).toEqual([{ trades: ['木作'], mode: 'percent', value: 5, includeCost: true }]))
    expect(await screen.findByText(/已調整 1 項單價/)).toBeTruthy()
    expect(screen.queryByRole('region', { name: '批次調價' })).toBeNull()
  })
})
