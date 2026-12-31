import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CatalogAdjustment, CatalogItem, CatalogPriceAdjustInput, CatalogPriceAdjustResult, CatalogPriceChange, PriceCheckInput, PriceCheckItem } from '../api/types.ts'
import { pendingPrices } from '../lib/pendingPrices.ts'
import CatalogPage from '../pages/CatalogPage.tsx'

const items: CatalogItem[] = [
  { id: 1, trade: '木作', name: '平釘天花板', unit: '坪', unitPrice: 4000, brandModel: '', unitCost: 3000, useCount: 3 },
  { id: 2, trade: '木作', name: '窗簾盒', unit: '尺', unitPrice: 1000, brandModel: '', unitCost: 500, useCount: 2 },
  { id: 3, trade: '油漆', name: '乳膠漆', unit: '坪', unitPrice: 1200, brandModel: '', unitCost: 0, useCount: 1 },
]

function result(input: CatalogPriceAdjustInput, ceilingPrice = 4000): CatalogPriceAdjustResult {
  const raised = (amount: number, moves: boolean) => (moves && amount > 0 ? amount + input.value : amount)
  const changes = items
    .map((item) => (item.id === 1 ? { ...item, unitPrice: ceilingPrice } : item))
    .filter((item) => (input.trades.length === 0 || input.trades.includes(item.trade)) && (!input.itemIds || input.itemIds.includes(item.id)))
    .map(({ id, trade, name, unit, brandModel, unitPrice, unitCost }): CatalogPriceChange => ({
      id, trade, name, unit, brandModel, clamped: false,
      oldPrice: unitPrice, newPrice: raised(unitPrice, !input.keepPrice), oldCost: unitCost, newCost: raised(unitCost, input.includeCost),
    }))
    .filter((change) => change.newPrice !== change.oldPrice || change.newCost !== change.oldCost)
  return { trades: ['木作', '油漆'], changes, clamped: 0, noCost: 1 }
}

function json(body: unknown) {
  return Promise.resolve(new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }))
}

describe('CatalogPriceAdjust', () => {
  const applied: CatalogPriceAdjustInput[] = []
  const checked: PriceCheckInput[] = []
  let last: CatalogAdjustment | null = null
  let kept: string[] = []
  let ceilingPrice = 4000

  beforeEach(() => {
    applied.length = 0
    checked.length = 0
    last = null
    kept = []
    ceilingPrice = 4000
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        const body = init?.body ? JSON.parse(String(init.body)) : null
        if (url.endsWith('/catalog/price-adjust/preview')) {
          return json(result(body, ceilingPrice))
        }
        if (url.endsWith('/catalog/price-check')) {
          checked.push(body)
          return json({ targetPercent: 20, items: [], open: [], signed: [{ caseId: 3, caseName: '林宅', revenue: 100000, profit: 30000, profitAfter: 26000, atMost: false }] })
        }
        if (url.endsWith('/catalog/price-adjust/7/undo')) {
          last = null
          const { changes } = result(applied[0])
          return json({ restored: changes.filter(({ name }) => !kept.includes(name)).map((change) => ({ ...change, oldPrice: change.newPrice, newPrice: change.oldPrice, oldCost: change.newCost, newCost: change.oldCost })), kept })
        }
        if (url.endsWith('/catalog/price-adjust')) {
          if (!body) {
            return json({ last })
          }
          if (body.seen.some(({ id, price }: PriceCheckItem) => id === 1 && price !== ceilingPrice)) {
            return Promise.resolve(new Response(JSON.stringify({ error: 'content_changed', message: '項目庫的價錢剛改過' }), { status: 409, headers: { 'Content-Type': 'application/json' } }))
          }
          applied.push(body)
          const done = result(body)
          last = { id: 7, adjustedAt: '2026-12-28T06:05:00Z', items: done.changes.length, prices: !body.keepPrice, costs: body.includeCost }
          return json(done)
        }
        return json(url.includes('/catalog') ? items : [])
      }),
    )
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  async function openPanel() {
    render(<CatalogPage />, { wrapper: MemoryRouter })
    fireEvent.click(await screen.findByRole('button', { name: '批次調價' }))
    return within(screen.getByRole('region', { name: '批次調價' }))
  }

  it('asks first what is being adjusted, and a cost raise says the margin drops', async () => {
    const panel = await openPanel()
    expect(panel.queryByLabelText(/調整幅度/)).toBeNull()
    expect(panel.getByRole('button', { name: '先選要調什麼' })).toBeDisabled()

    fireEvent.click(panel.getByRole('button', { name: '廠商漲價（調成本）' }))
    fireEvent.click(await panel.findByRole('button', { name: '木作' }))
    fireEvent.click(panel.getByRole('button', { name: '固定金額' }))
    fireEvent.change(panel.getByLabelText(/每項加減/), { target: { value: '200' } })
    expect(await panel.findByText(/每賣一項都少賺/)).toHaveTextContent('售價不變，平均毛利 37.5% → 25%，每賣一項都少賺。')
    expect(panel.getByText('另外 1 項沒填成本，這次調不到。')).toBeInTheDocument()

    fireEvent.click(panel.getByRole('button', { name: '一起調，毛利不變' }))
    expect(await panel.findByText(/成本和售價一起調/)).toBeInTheDocument()
    fireEvent.click(panel.getByRole('button', { name: '確定調整 2 項' }))
    await waitFor(() => expect(applied).toEqual([{ trades: ['木作'], mode: 'amount', value: 200, includeCost: true, keepPrice: false, keepMargin: true, itemIds: [1, 2], seen: [{ id: 1, price: 4000, cost: 3000 }, { id: 2, price: 1000, cost: 500 }] }]))
  })

  it('adjusts only the ticked items and says the cost did not move', async () => {
    const panel = await openPanel()
    fireEvent.click(panel.getByRole('button', { name: '我要調售價' }))
    expect(panel.queryByRole('group', { name: '售價要不要跟著調' })).toBeNull()
    fireEvent.click(panel.getByRole('button', { name: '固定金額' }))
    fireEvent.change(panel.getByLabelText(/每項加減/), { target: { value: '190' } })
    expect(await panel.findByText('3 項都會調')).toBeInTheDocument()
    expect(panel.getByText(/成本維持原本的數字/)).toHaveTextContent('1 項沒填成本，算不出毛利')
    fireEvent.click(panel.getByRole('button', { name: '全部不勾' }))
    expect(panel.getByRole('button', { name: '確定調整' })).toBeDisabled()
    fireEvent.click(panel.getByRole('checkbox', { name: /平釘天花板/ }))
    expect(panel.getByText('3 項裡勾了 1 項')).toBeInTheDocument()
    expect(panel.getByText(/成本維持原本的數字/)).toHaveTextContent('毛利 25% → 28.4%，前提是廠商沒漲價')
    expect(applied).toHaveLength(0)

    fireEvent.click(panel.getByRole('button', { name: '確定調整 1 項' }))
    expect(await screen.findByText(/調了 1 項售價，成本沒有動/)).toBeInTheDocument()
    expect(applied).toEqual([{ trades: [], mode: 'amount', value: 190, includeCost: false, keepPrice: false, keepMargin: false, itemIds: [1], seen: [{ id: 1, price: 4000, cost: 3000 }] }])
    expect(screen.queryByRole('region', { name: '批次調價' })).toBeNull()
    expect(await screen.findByText('已簽的 1 案會少賺')).toBeInTheDocument()
    expect(checked).toEqual([{ items: [{ id: 1, price: 4000, cost: 3000 }] }])
  })

  it('shows the new prices instead of raising them twice when the library changed since the preview', async () => {
    const panel = await openPanel()
    fireEvent.click(panel.getByRole('button', { name: '我要調售價' }))
    fireEvent.click(panel.getByRole('button', { name: '固定金額' }))
    fireEvent.change(panel.getByLabelText(/每項加減/), { target: { value: '190' } })
    const confirm = await panel.findByRole('button', { name: '確定調整 3 項' })
    ceilingPrice = 4190
    fireEvent.click(confirm)
    expect(await panel.findByText('項目庫的價錢剛改過')).toBeInTheDocument()
    expect(panel.getByRole('checkbox', { name: /平釘天花板/ }).closest('label')).toHaveTextContent('4,380')
    expect(applied).toHaveLength(0)
    fireEvent.click(panel.getByRole('button', { name: '確定調整 3 項' }))
    await waitFor(() => expect(applied).toHaveLength(1))
    expect(applied[0].seen?.[0]).toEqual({ id: 1, price: 4190, cost: 3000 })
  })

  it('undoes the last adjustment, naming what was edited since', async () => {
    const panel = await openPanel()
    fireEvent.click(panel.getByRole('button', { name: '廠商漲價（調成本）' }))
    fireEvent.change(panel.getByLabelText(/調整幅度/), { target: { value: '8' } })
    fireEvent.click(await panel.findByRole('button', { name: '確定調整 2 項' }))
    const undo = await screen.findByRole('button', { name: '復原這次批次調價' })
    expect(pendingPrices().map(({ id }) => id)).toEqual([1, 2])
    kept = ['窗簾盒']
    fireEvent.click(undo)
    expect(await screen.findByText('已把 1 項改回調價前的數字。「窗簾盒」之後改過或刪了，維持現在的樣子。')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '復原這次批次調價' })).toBeNull()
    expect(pendingPrices().map(({ id }) => id)).toEqual([2])
  })
})
