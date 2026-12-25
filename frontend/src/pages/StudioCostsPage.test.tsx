import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { StudioCost, StudioCosts } from '../api/types.ts'
import StudioCostsPage from './StudioCostsPage.tsx'
import { openRowMenu } from '../test/rowMenu.ts'

const rent: StudioCost = {
  id: 4,
  name: '房租',
  amount: 35000,
  day: 5,
  everyMonths: 1,
  fromMonth: '2026-10',
  lastMonth: '',
  keepsPast: true,
  editFrom: '2027-01',
  months: [
    { month: '2026-12', on: '2026-12-05', name: '房租', amount: 35000, usualAmount: 35000 },
    { month: '2027-01', on: '2027-01-05', name: '房租', amount: 35000, usualAmount: 35000 },
  ],
}

function serve(costs: StudioCost[], next: Partial<StudioCosts> = {}) {
  const requests: { method: string; url: string; body: unknown }[] = []
  const listed: StudioCosts = { today: '2026-12-09', monthlyTotal: 35000, costs }
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET'
      requests.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : undefined })
      return Promise.resolve(new Response(JSON.stringify(method === 'GET' ? listed : { ...listed, ...next }), { headers: { 'Content-Type': 'application/json' } }))
    }),
  )
  return requests
}

function renderPage(hash = '') {
  render(
    <MemoryRouter initialEntries={[`/money/studio-costs${hash}`]}>
      <StudioCostsPage />
    </MemoryRouter>,
  )
}

describe('StudioCostsPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('adds a common cost with an amount and a day', async () => {
    const requests = serve([], { costs: [rent], savedId: 4 })
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: '＋ 房租' }))
    const form = screen.getByRole('form', { name: '新增固定開銷' })
    fireEvent.click(within(form).getByRole('button', { name: '儲存' }))
    expect(await within(form).findByText(/請填整數金額/)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('每次金額（NT$）'), { target: { value: '3.5萬' } })
    fireEvent.click(within(form).getByRole('button', { name: '儲存' }))
    expect(await within(form).findByText('請選幾號付')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText(/^幾號付/), { target: { value: '5' } })
    fireEvent.click(within(form).getByRole('button', { name: '儲存' }))

    expect(await screen.findByText('✓ 已儲存')).toBeInTheDocument()
    expect(screen.getByText('每月 5 日・下次 2027/1/5')).toBeInTheDocument()
    expect(requests.at(-1)).toEqual({ method: 'POST', url: '/api/studio-costs', body: { name: '房租', amount: 35000, day: 5, everyMonths: 1, fromMonth: '2026-12', lastMonth: '' } })
    expect(screen.queryByRole('button', { name: '＋ 房租' })).not.toBeInTheDocument()
  })

  it('changes a cost from the next payment on and refuses a past month', async () => {
    const requests = serve([rent], { savedId: 4 })
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: '編輯：房租' }))
    expect(screen.getByLabelText('從哪個月起改')).toHaveValue('2027-01')
    fireEvent.change(screen.getByLabelText('從哪個月起改'), { target: { value: '2026-11' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    expect(await screen.findByText('過去的月份不能改，請選這個月或以後')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText(/^從哪個月起改/), { target: { value: '2027-01' } })
    fireEvent.change(screen.getByLabelText('每次金額（NT$）'), { target: { value: '36000' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    await screen.findByText('✓ 已儲存')
    expect(requests.at(-1)).toMatchObject({ method: 'PUT', url: '/api/studio-costs/4', body: { amount: 36000, fromMonth: '2027-01' } })
  })

  it('opens the months of the linked cost and marks one as not paid', async () => {
    const unpaid = { ...rent, months: [{ ...rent.months[0], amount: 0 }, rent.months[1]] }
    const requests = serve([rent], { costs: [unpaid], savedId: 4 })
    renderPage('#studio-cost-4')
    const december = await screen.findByRole('group', { name: '房租 12 月這一次' })
    fireEvent.click(within(december).getByRole('button', { name: '這個月沒付' }))
    expect(await screen.findByText('12/5 沒付')).toBeInTheDocument()
    expect(requests.at(-1)).toEqual({ method: 'PUT', url: '/api/studio-costs/4/months/2026-12', body: { amount: 0 } })
    fireEvent.click(within(december).getByRole('button', { name: /照平常/ }))
    await vi.waitFor(() => expect(requests.at(-1)?.body).toEqual({ amount: null }))
  })

  it('says what stays before deleting', async () => {
    const requests = serve([rent], { costs: [], monthlyTotal: 0 })
    renderPage()
    await screen.findByText('房租')
    fireEvent.click(within(openRowMenu({ about: '房租' })).getByRole('menuitem', { name: '刪除' }))
    const confirm = screen.getByRole('alertdialog', { name: '刪除「房租」' })
    expect(confirm).toHaveTextContent('已經扣過的月份照舊留在現金流和月報')
    fireEvent.click(within(confirm).getByRole('button', { name: '確定刪除' }))
    expect(await screen.findByRole('button', { name: '＋ 房租' })).toBeInTheDocument()
    expect(requests.at(-1)).toMatchObject({ method: 'DELETE', url: '/api/studio-costs/4' })
  })

  it('records a purchase on its date', async () => {
    const requests = serve([rent], { savedId: 4 })
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: '記單次開銷' }))
    fireEvent.change(screen.getByLabelText('名稱'), { target: { value: '買電腦' } })
    fireEvent.change(screen.getByLabelText('金額（NT$）'), { target: { value: '45000' } })
    fireEvent.change(screen.getByLabelText('日期'), { target: { value: '2026-12-07' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    await screen.findByText('✓ 已儲存')
    expect(requests.at(-1)?.body).toEqual({ name: '買電腦', amount: 45000, day: 7, everyMonths: 0, fromMonth: '2026-12', lastMonth: '' })
  })
})
