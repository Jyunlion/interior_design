import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CashBalance, CashFlow } from '../api/types.ts'
import { announceRecorded } from '../lib/recorded.ts'
import { keepTrial } from '../lib/useCashTrial.ts'
import CashFlowPage from './CashFlowPage.tsx'

const flow: CashFlow = {
  today: '2026-12-09',
  until: '2027-02-06',
  days: 60,
  confirmedIn: 400000,
  estimatedIn: 300000,
  confirmedOut: 50000,
  estimatedOut: 500000,
  notIncluded: [
    { direction: 'in', kind: 'milestone', reason: 'after_window', on: '2027-03-10', caseId: 1, caseName: '林宅', label: '驗收款', amount: 500000, milestoneId: 9 },
    { direction: 'out', kind: 'crew', reason: 'after_window', on: '2027-03-05', caseId: 1, caseName: '林宅', label: '油漆・阿漆', amount: 60000 },
    { direction: 'in', kind: 'milestone', reason: 'no_date', caseId: 2, caseName: '陳宅', label: '油漆完工', amount: 100000, milestoneId: 12 },
    { direction: 'in', kind: 'archived_case', reason: 'archived', caseId: 3, caseName: '王宅', label: '2 期還沒收', amount: 80000 },
  ],
  undatedOut: [
    { caseId: 1, caseName: '林宅', trade: '木作', amount: 35000, reason: 'visits_over' },
    { caseId: 1, caseName: '林宅', trade: '清潔', amount: 8000, reason: 'not_scheduled' },
  ],
  balance: null,
  missingCosts: [{ caseId: 2, caseName: '陳宅', trade: '油漆', materialsOnly: false }],
  weeks: [
    {
      start: '2026-12-07',
      end: '2026-12-13',
      confirmedIn: 400000,
      estimatedIn: 0,
      confirmedOut: 50000,
      estimatedOut: 0,
      items: [
        { on: '2026-12-09', originalOn: '2026-12-07', direction: 'in', kind: 'receivable', estimated: false, overdue: true, caseId: 1, caseName: '林宅', label: '開工', amount: 400000, milestoneId: 7 },
        { on: '2026-12-09', originalOn: '2026-11-30', direction: 'out', kind: 'payable', estimated: false, overdue: false, caseId: 1, caseName: '林宅', label: '阿明・水電', amount: 50000 },
      ],
    },
    {
      start: '2026-12-14',
      end: '2026-12-20',
      confirmedIn: 0,
      estimatedIn: 0,
      confirmedOut: 0,
      estimatedOut: 500000,
      items: [{ on: '2026-12-16', originalOn: '2026-12-16', direction: 'out', kind: 'crew', estimated: true, overdue: false, caseId: 1, caseName: '林宅', label: '水電・阿明', amount: 500000 }],
    },
    {
      start: '2026-12-21',
      end: '2026-12-27',
      confirmedIn: 0,
      estimatedIn: 300000,
      confirmedOut: 0,
      estimatedOut: 0,
      items: [{ on: '2026-12-23', originalOn: '2026-12-16', direction: 'in', kind: 'milestone', estimated: true, overdue: false, caseId: 1, caseName: '林宅', label: '中期', amount: 300000 }],
    },
  ],
}

const entered = (amount: number, overrides: Partial<CashBalance> = {}): CashBalance => ({ amount, enteredOn: '2026-12-09', moneyIn: 0, moneyOut: 0, now: amount, moves: [], ...overrides })

const followed = entered(200000, {
  enteredOn: '2026-12-01',
  moneyIn: 436000,
  moneyOut: 126000,
  now: 510000,
  moves: [
    { kind: 'payment', id: 3, on: '2026-12-08', direction: 'in', caseId: 1, caseName: '林宅', label: '開工', amount: 436000, milestoneId: 7 },
    { kind: 'expense', id: 3, on: '2026-12-01', direction: 'out', caseId: 1, caseName: '林宅', label: '阿明・水電', amount: 126000 },
  ],
})

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/money/cash-flow']}>
      <CashFlowPage />
    </MemoryRouter>,
  )
}

describe('CashFlowPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
    keepTrial(null)
  })

  const answer = () => screen.getAllByRole('status')[0]
  const serveFlow = (balance: CashBalance | null = null, saveStatus = 200) => {
    const saved: unknown[] = []
    const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
      const headers = { 'Content-Type': 'application/json' }
      if (init?.method !== 'PUT') {
        return Promise.resolve(new Response(JSON.stringify({ ...flow, balance }), { headers }))
      }
      const input = JSON.parse(String(init.body)) as { amount: number; fromPhone: boolean }
      saved.push(input)
      return Promise.resolve(new Response(JSON.stringify(entered(input.amount, input.fromPhone ? { check: 'from_phone' } : {})), { status: saveStatus, headers }))
    })
    vi.stubGlobal('fetch', fetchMock)
    return { fetchMock, saved }
  }

  it('says when money runs short, by how much, and what can be collected', async () => {
    const { fetchMock } = serveFlow(entered(100000))
    renderPage()

    const picture = await screen.findByRole('img', { name: /未來 60 天的帳上餘額/ })
    expect(fetchMock.mock.calls[0][0]).toBe('/api/cash-flow?days=60')
    expect(picture).toHaveAccessibleName(/今天 12\/9 NT\$\s450,000；12\/16 起不夠；最低 12\/16 -NT\$\s50,000；2\/6 NT\$\s250,000；12\/16 起含估計/)
    expect(answer()).toHaveTextContent('12/16 起錢不夠，最多差 NT$ 50,000')
    expect(within(answer()).getByRole('link', { name: '還有款項和支出沒算進來' })).toHaveAttribute('href', '#cash-gaps')

    const rescue = screen.getByRole('region', { name: '現在可以收的錢' })
    expect(rescue).toHaveTextContent(/圖上已經算進這些錢，全部收到，最多還是差 NT\$\s50,000。/)
    expect(within(rescue).getByRole('link', { name: /林宅・開工.*逾期，原應 12\/7 收.*400,000/ })).toHaveAttribute('href', '/cases/1?tab=payments#payment-7')

    const shortWeek = screen.getByRole('listitem', { name: '12/14–12/20 這週' })
    expect(shortWeek).toHaveClass('cash-week--short')
    expect(shortWeek.querySelector('summary')).toHaveTextContent(/淨收付 -500,000週末結餘 -50,000/)
    expect(within(shortWeek).getByText('估計')).toBeInTheDocument()
    expect(screen.getByText('12/7–12/13').closest('details')).not.toHaveAttribute('open')
    expect(screen.getByRole('group', { name: '60 天合計' })).toHaveTextContent('收 NT$ 700,000（估計 NT$ 300,000）付 NT$ 550,000（估計 NT$ 500,000）')
    const later = screen.getByRole('heading', { name: '60 天內收不到的錢' }).closest('details') as HTMLElement
    expect(later.querySelector('summary')).toHaveTextContent('2 筆・NT$ 600,000')
    expect(within(later).getAllByRole('link').map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      [expect.stringMatching(/^陳宅・油漆完工推不出日期，還沒設請款時機或開工與完工日.*100,000$/), '/cases/2?tab=payments#payment-12'],
      [expect.stringMatching(/^林宅・驗收款預計 (2027\/)?3\/10 收.*500,000$/), '/cases/1?tab=payments#payment-9'],
    ])
    expect(screen.getByRole('link', { name: /王宅・2 期還沒收.*案件已封存.*80,000/ })).toHaveAttribute('href', '/cases/3?tab=payments')
    expect(screen.getByRole('link', { name: /林宅・油漆・阿漆.*預計 (2027\/)?3\/5 付.*60,000/ })).toHaveAttribute('href', '/cases/1?tab=schedule')
    expect(screen.getByRole('link', { name: /林宅.*還沒排進場：清潔 NT\$\s8,000.*進場日過了，報價成本還有剩：木作 NT\$\s35,000/ })).toHaveAttribute('href', '/cases/1?tab=schedule')
    expect(screen.getByRole('heading', { name: '不知道成本的工種 1 個' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /陳宅.*沒填成本或工錢：油漆/ })).toHaveAttribute('href', '/cases/2?tab=expenses')

    fireEvent.click(screen.getByRole('button', { name: '只看確定' }))
    expect(answer()).toHaveTextContent('到 2/6 都夠付，最低剩 NT$ 450,000')
    expect(screen.queryByRole('region', { name: '現在可以收的錢' })).not.toBeInTheDocument()
    expect(screen.queryByText(/起含估計/)).not.toBeInTheDocument()
    expect(screen.getByRole('listitem', { name: '12/14–12/20 這週' }).querySelector('details')).toBeNull()
  })

  it('does not call it a shortage before the balance is filled in', async () => {
    serveFlow()
    renderPage()

    const picture = await screen.findByRole('img', { name: /還沒填帳上現金，從 0 起算/ })
    expect(picture).not.toHaveAccessibleName(/不夠/)
    expect(answer()).toHaveTextContent('帳上要有 NT$ 150,000 才夠付到 2/6')
    expect(answer()).toHaveTextContent('還沒填帳上現金，下圖從 0 起算。')
    expect(screen.queryByRole('region', { name: '現在可以收的錢' })).not.toBeInTheDocument()
    expect(screen.getByRole('listitem', { name: '12/14–12/20 這週' })).not.toHaveClass('cash-week--short')

    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    expect(screen.getByText('請填整數金額，例如 300,000 或 30 萬')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('現在帳上現金'), { target: { value: '0' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    expect(await screen.findByText(/12\/16 起錢不夠/)).toBeInTheDocument()
    expect(screen.getByText(/今天帳上約/).parentElement).toHaveTextContent('NT$ 0')
  })

  it('says how the figure of today came about and lists the records behind it', async () => {
    serveFlow(followed)
    renderPage()

    const story = await screen.findByText('12/1 填 200,000，之後收 436,000、付 126,000')
    expect(screen.getByText(/今天帳上約/).parentElement).toHaveTextContent('NT$ 510,000')
    expect(answer()).toHaveTextContent('到 2/6 都夠付，最低剩 NT$ 360,000')
    const list = within(story.closest('details') as HTMLElement)
    expect(list.getByRole('link', { name: /林宅・開工.*12\/8.*436,000/ })).toHaveAttribute('href', '/cases/1?tab=payments#payment-7')
    expect(list.getByRole('link', { name: /阿明・水電.*12\/1，填好之後才記的.*126,000/ })).toHaveAttribute('href', '/cases/1?tab=expenses')
    expect(list.getByText(/付款日在 12\/1 以前的，當作填的時候已經在帳上/)).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: '和銀行對帳' })).not.toBeInTheDocument()
  })

  it('shows the new balance as soon as something is recorded from the + button', async () => {
    let now = 510000
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(JSON.stringify({ ...flow, balance: { ...followed, now } }), { headers: { 'Content-Type': 'application/json' } }))),
    )
    renderPage()
    expect((await screen.findByText(/今天帳上約/)).parentElement).toHaveTextContent('NT$ 510,000')
    now = 90000
    act(() => announceRecorded(1))
    await vi.waitFor(() => expect(screen.getByText(/今天帳上約/).parentElement).toHaveTextContent('NT$ 90,000'))
    expect(answer()).toHaveTextContent('12/16 起錢不夠')
  })

  it('accepts the calculated figure with one tap or takes the real one', async () => {
    const { saved } = serveFlow({ ...followed, check: 'old' })
    renderPage()

    const check = await screen.findByRole('group', { name: '和銀行對帳' })
    expect(check).toHaveTextContent('12/1 之後沒有和銀行對過。')
    fireEvent.click(within(check).getByRole('button', { name: '和銀行一樣' }))
    expect(await screen.findByText('今天填 510,000，之後沒有收付')).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: '和銀行對帳' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '改金額' }))
    fireEvent.change(screen.getByLabelText('現在帳上現金'), { target: { value: '10萬' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    expect(await screen.findByText(/最多差/)).toBeInTheDocument()
    expect(saved).toEqual([{ amount: 510000, fromPhone: false }, { amount: 100000, fromPhone: false }])
  })

  it('moves the balance off this phone once and asks for a check', async () => {
    localStorage.setItem('cashFlowOpeningBalance', '20萬')
    const { saved } = serveFlow()
    renderPage()

    expect(await screen.findByRole('group', { name: '和銀行對帳' })).toHaveTextContent('不知道這個金額是哪天填的')
    expect(screen.getByText(/手機上原本填的 200,000/)).toBeInTheDocument()
    expect(saved).toEqual([{ amount: 200000, fromPhone: true }])
    expect(localStorage.getItem('cashFlowOpeningBalance')).toBeNull()
  })

  it('keeps the phone figure when it cannot be moved, and drops it when the studio already has one', async () => {
    localStorage.setItem('cashFlowOpeningBalance', '200000')
    serveFlow(null, 500)
    renderPage()
    expect(await screen.findByText('還沒填帳上現金，下圖從 0 起算。')).toBeInTheDocument()
    expect(localStorage.getItem('cashFlowOpeningBalance')).toBe('200000')
    cleanup()

    const { saved } = serveFlow(followed)
    renderPage()
    expect(await screen.findByText(/今天帳上約/)).toBeInTheDocument()
    expect(saved).toEqual([])
    expect(localStorage.getItem('cashFlowOpeningBalance')).toBeNull()
  })

  it('shows the rent by name in the week and in the balance, and takes back a month that was not paid', async () => {
    const rent = { costId: 9, month: '2026-12', on: '2026-12-05', name: '房租', amount: 35000, usualAmount: 35000 }
    const requests: string[] = []
    const withRent: CashFlow = {
      ...flow,
      studioCostCount: 1,
      studioCostMonthly: 35000,
      weeks: [{ ...flow.weeks[0], confirmedOut: 85000, items: [...flow.weeks[0].items, { on: '2026-12-11', originalOn: '2026-12-11', direction: 'out', kind: 'studio_cost', estimated: false, overdue: false, caseId: 0, caseName: '', label: '軟體訂閱', amount: 35000, studioCostId: 8 }] }],
      balance: { ...followed, moneyOut: 35000, moves: [{ kind: 'studio_cost', id: 9, on: '2026-12-05', direction: 'out', caseId: 0, caseName: '', label: '房租', amount: 35000, studioCost: rent }] },
    }
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        requests.push(`${init?.method ?? 'GET'} ${url} ${String(init?.body ?? '')}`.trim())
        return Promise.resolve(new Response(JSON.stringify(init?.method === 'PUT' ? { today: flow.today, monthlyTotal: 35000, costs: [] } : withRent), { headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    renderPage()

    const week = await screen.findByRole('listitem', { name: '12/7–12/13 這週' })
    expect(within(week).getByRole('link', { name: /^軟體訂閱.*12\/11確定工作室開銷/ })).toHaveAttribute('href', '/money/studio-costs#studio-cost-8')
    expect(within(week).getByText(/確定要付：.*工作室開銷 NT\$\s35,000/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /工作室開銷.*每月約 NT\$\s35,000/ })).toHaveAttribute('href', '/money/studio-costs')

    fireEvent.click(within(screen.getByRole('group', { name: '房租 12 月這一次' })).getByRole('button', { name: '這個月沒付' }))
    await vi.waitFor(() => expect(requests.slice(1)).toEqual(['PUT /api/studio-costs/9/months/2026-12 {"amount":0}', 'GET /api/cash-flow?days=60']))
  })

  it('offers to add fixed costs until there is one', async () => {
    serveFlow(entered(100000, { studioCostsIncluded: [{ costId: 9, month: '2026-12', on: '2026-12-09', name: '房租', amount: 35000, usualAmount: 35000 }] }))
    renderPage()
    expect(await screen.findByRole('link', { name: '房租、薪水也算進來' })).toHaveAttribute('href', '/money/studio-costs')
    expect(screen.getByText(/今天要付的房租\s35,000，當作填的時候已經付了/)).toBeInTheDocument()
  })

  it('tries a late payment, an extra cost and a dated leftover without saving anything, then goes back', async () => {
    const { fetchMock } = serveFlow(entered(100000))
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: /^試算/ }))

    expect(screen.getByRole('heading', { name: '試算中' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '改金額' })).not.toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: '主要導覽' })).not.toBeInTheDocument()
    expect(screen.getByText('點一筆收付來改，或加一筆')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /^林宅・開工.*400,000/ }))
    const late = screen.getByRole('dialog', { name: '林宅・開工' })
    expect(late).toHaveTextContent('原本 12/9 收 400,000')
    fireEvent.click(within(late).getByRole('button', { name: /晚兩週/ }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByText('最低點少 400,000，一樣 12/16 起不夠')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: /^試算：.*原本最低 12\/16 -NT\$\s50,000/ })).toBeInTheDocument()
    expect(screen.getByRole('listitem', { name: '12/14–12/20 這週' }).querySelector('summary')).toHaveTextContent('原本 -50,000')
    const changes = screen.getByRole('region', { name: '試算改了什麼' })
    expect(changes).toHaveTextContent('12/9 → 12/23 收')
    expect(within(changes).getByRole('link', { name: '提醒業主或改期限：林宅・開工' })).toHaveAttribute('href', '/cases/1?tab=payments#payment-7')

    fireEvent.click(screen.getByRole('button', { name: '＋ 加一筆' }))
    const extra = screen.getByRole('dialog', { name: '加一筆試算' })
    fireEvent.click(within(extra).getByRole('button', { name: '加進試算' }))
    expect(within(extra).getByText('請填整數金額，例如 300,000 或 30 萬')).toBeInTheDocument()
    fireEvent.change(within(extra).getByLabelText('金額（NT$）'), { target: { value: '60萬' } })
    fireEvent.change(within(extra).getByLabelText('名稱（選填）'), { target: { value: '新案簽約款' } })
    fireEvent.click(within(extra).getByRole('button', { name: '加進試算' }))
    expect(within(extra).getByText('請選日期')).toBeInTheDocument()
    fireEvent.change(within(extra).getByLabelText('日期'), { target: { value: '2026-12-15' } })
    fireEvent.click(within(extra).getByRole('button', { name: '加進試算' }))
    expect(within(changes).getByText('加的，12/15 收')).toBeInTheDocument()
    expect(answer()).toHaveTextContent('都夠付')

    fireEvent.click(screen.getByRole('button', { name: /^林宅・清潔還沒排進場/ }))
    fireEvent.click(within(screen.getByRole('dialog', { name: '林宅・清潔' })).getByRole('button', { name: /一週後/ }))
    expect(within(changes).getByRole('heading', { name: '改了 3 筆' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^林宅・清潔還沒排進場/ })).not.toBeInTheDocument()

    fireEvent.click(within(changes).getByRole('button', { name: '拿掉 林宅・清潔' }))
    expect(within(changes).getByRole('heading', { name: '改了 2 筆' })).toBeInTheDocument()
    fireEvent.click(within(changes).getByRole('button', { name: '復原「林宅・清潔」' }))
    expect(within(changes).getByRole('heading', { name: '改了 3 筆' })).toBeInTheDocument()

    cleanup()
    renderPage()
    expect(await screen.findByRole('heading', { name: '改了 3 筆' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '回到原本' }))
    expect(screen.getByText('12/16 起錢不夠，', { exact: false })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '改金額' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: '試算改了什麼' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '復原「3 筆試算」' }))
    expect(screen.getByRole('heading', { name: '改了 3 筆' })).toBeInTheDocument()

    expect(fetchMock.mock.calls.map(([, init]) => init?.method ?? 'GET')).toEqual(['GET', 'GET'])
    expect(localStorage).toHaveLength(0)
    expect(sessionStorage).toHaveLength(0)
  })

  it('opens the records of the day tapped on the picture', async () => {
    serveFlow(entered(100000))
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: /^試算/ }))
    const picture = screen.getByRole('img', { name: /^試算/ })
    vi.spyOn(picture, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 600, 200))
    fireEvent(picture, new MouseEvent('pointerdown', { bubbles: true, clientX: 92 }))
    const day = screen.getByRole('region', { name: '12/16（三）的收付' })
    fireEvent.click(within(day).getByRole('button', { name: /^林宅・水電・阿明/ }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '不付了' }))
    expect(answer()).toHaveTextContent('都夠付')
    fireEvent.click(within(day).getByRole('button', { name: /加一筆/ }))
    expect(within(screen.getByRole('dialog')).getByLabelText('日期')).toHaveValue('2026-12-16')
  })
})
