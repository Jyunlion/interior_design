import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { type CaseLookback, caseLookbackApi } from '../api/caseLookback.ts'
import { makeLookback, makeLookbackTrade } from '../test/caseLookback.ts'
import CaseLookbackPage from './CaseLookbackPage.tsx'
import { ApiError } from '../api/request.ts'

const tiles = { id: 5, name: '浴室貼磚', unit: '坪', brandModel: '', caseCost: 3000, from: 3000, to: 3360 }
const patch = { id: 6, name: '牆面修補', unit: '處', brandModel: '', caseCost: 800, from: 750, to: 896 }

const tiling = makeLookbackTrade({
  state: 'over',
  quotedCost: 300000,
  spent: 336000,
  gap: 36000,
  recovered: 20000,
  expenses: [{ id: 1, spentOn: '2026-12-01', payee: '阿土', note: '貼磚工資', amount: 336000 }],
  refusal: '',
  changes: [tiles, patch],
})

function show(lookback: CaseLookback) {
  vi.spyOn(caseLookbackApi, 'get').mockResolvedValue(lookback)
  render(
    <MemoryRouter initialEntries={['/cases/7/lookback']}>
      <Routes>
        <Route path="/cases/:caseId/lookback" element={<CaseLookbackPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

afterEach(() => vi.restoreAllMocks())

describe('結案檢討', () => {
  it('先說賺多少，再列工種和背後的支出', async () => {
    show(makeLookback({ trades: [tiling], quotedCost: 490000, gap: 36000, absorbed: 36000, recovered: 20000 }))
    expect(await screen.findByRole('heading', { name: /最後賺 NT\$\s174,000，比報價時預估少 NT\$\s36,000，差最多的是泥作。/ })).toBeInTheDocument()
    const paid = screen.getByRole('region', { name: '多花的錢誰付' })
    expect(paid).toHaveTextContent(/業主，用變更單NT\$\s20,000自己吸收NT\$\s36,000/)
    const expenses = screen.getByRole('list', { name: '泥作的支出', hidden: true })
    expect(within(expenses).getByText('阿土')).toBeInTheDocument()
  })

  it('看過舊成本和新成本再更新，可以留一項不改，也可以復原', async () => {
    const lookback = makeLookback({ trades: [tiling], gap: 36000, absorbed: 36000 })
    show(lookback)
    const learned = { ...lookback, trades: [{ ...tiling, changes: [], learned: { trade: '泥作', on: '2026-12-26', items: [tiles] } }] }
    const learn = vi.spyOn(caseLookbackApi, 'learn').mockResolvedValue(learned)
    const unlearn = vi.spyOn(caseLookbackApi, 'unlearn').mockResolvedValue({ ...lookback, kept: 1 })

    fireEvent.click(await screen.findByRole('button', { name: '看 2 項成本要改成多少：泥作' }))
    expect(screen.getByRole('checkbox', { name: /浴室貼磚.*3,000.*改成.*3,360/ })).toBeChecked()
    fireEvent.click(screen.getByRole('checkbox', { name: /牆面修補/ }))
    fireEvent.click(screen.getByRole('button', { name: '更新 1 項成本' }))
    expect(learn).toHaveBeenCalledWith(7, { trade: '泥作', items: [tiles] })
    expect(await screen.findByText(/已更新項目庫 1 項成本/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '復原：泥作的成本' }))
    expect(unlearn).toHaveBeenCalledWith(7, { trade: '泥作' })
    expect(await screen.findByText(/1 項的成本後來又改過/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '看 2 項成本要改成多少：泥作' })).toBeInTheDocument()
  })

  it('成本剛被改過時說明原因，不當成已更新', async () => {
    show(makeLookback({ trades: [tiling] }))
    vi.spyOn(caseLookbackApi, 'learn').mockRejectedValue(new ApiError(409, 'content_changed', '項目庫的成本剛改過'))
    fireEvent.click(await screen.findByRole('button', { name: /要改成多少：泥作/ }))
    fireEvent.click(screen.getByRole('button', { name: '更新 2 項成本' }))
    expect(await screen.findByText('項目庫的成本剛改過')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '更新 2 項成本' })).toBeEnabled()
  })

  it('支出太少時不下結論，帶她去補', async () => {
    show(makeLookback({ reading: 'few', spent: 60000, trades: [{ ...tiling, refusal: 'not_over' }] }))
    expect(await screen.findByRole('heading', { name: '記的支出太少，看不準。' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '去補支出' })).toHaveAttribute('href', '/cases/7?tab=expenses')
    expect(screen.queryByRole('heading', { name: '下次怎麼報' })).not.toBeInTheDocument()
  })

  it('範例案件不給更新項目庫', async () => {
    show(makeLookback({ sample: true, trades: [tiling] }))
    expect(await screen.findByText(/範例不會改到你的項目庫/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /要改成多少：泥作/ })).not.toBeInTheDocument()
  })

  it('還沒驗收或沒簽過報價時說明', async () => {
    const lookback = makeLookback()
    show({ ...lookback, report: lookback.report && { ...lookback.report, completed: false } })
    expect(await screen.findByRole('link', { name: '看現在的預估毛利' })).toHaveAttribute('href', '/cases/7?tab=expenses#profit')
  })
})
