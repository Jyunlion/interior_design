import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CaseCashGap } from '../api/cashGap.ts'
import type { Aircon, Door, LineItem, Quote, Selection } from '../api/types.ts'
import { emptyListAnswers } from '../test/emptyLists.ts'
import { heldServer } from '../test/heldServer.ts'
import QuotePage from './QuotePage.tsx'

const ceiling: LineItem = { trade: '木作', name: '天花板', unit: '坪', quantityMilli: 10000, unitPrice: 3000, brandModel: '', note: '' }
const quote: Quote = {
  id: 4, caseId: 7, version: 1, status: 'draft', subtotal: 30000, discount: 0, total: 30000, items: [{ ...ceiling, amount: 30000 }],
  sentAt: null, confirmedAt: null, confirmedBy: '', shareToken: '', createdAt: '2026-12-10T02:00:00Z', terms: '', signed: false, validUntil: '', expired: false,
}
const aircon: Aircon = {
  id: 1, space: '主臥', kind: '壁掛式', place: '床側', quantity: 1, coolingW: 2800, outdoor: '後陽台', drain: '自然排水', power: '220V', alsoCools: '', westSun: false, topFloor: false, note: '', clientNote: '', addedByClient: false, needsReview: false, createdAt: '',
}
const door: Door = { id: 1, space: '主臥', kind: '房間門', place: '', quantity: 1, widthCm: 90, heightCm: 210, opening: '單開', swing: '往內推，鉸鏈在左', finish: '木紋美耐板', lock: '', stopper: '', note: '', clientNote: '', addedByClient: false, needsReview: false, createdAt: '' }
const milestones = [
  { id: 1, name: '簽約', amount: 9000, status: 'pending' },
  { id: 2, name: '木作完成', amount: 21000, status: 'pending' },
]
const payments = { milestones, suggested: [], designFees: [], advances: [], unbilledAdvances: [], splitBase: { basis: 'quote', total: 30000 } }
const terms = { amount: 21000, percentMilli: 70000, trade: '木作' }
const earlier = { id: 2, number: 2, before: { ...terms, name: '木作完成', kind: 'trade_done' as const }, after: { ...terms, name: '木作進場', kind: 'trade_start' as const } }

function gapOf(amount: number, suggestions: CaseCashGap['suggestions'] = []): Partial<CaseCashGap> {
  return { today: '2026-12-28', days: 60, quote: 'draft', usualOrder: false, opening: 0, items: [], missing: [], leftOut: [], suggestions, lowest: { on: '2027-01-20', amount, before: { number: 2, name: '木作完成', on: '2027-01-25' } } }
}

function open({ aircons = [] as Aircon[], doors = [] as Door[], selections = [] as Selection[], gap = gapOf(5000), items = [ceiling], unneeded = [] as string[], basis = 'quote', version = 1 } = {}) {
  let saved: Quote = { ...quote, version, items: items.map((item) => ({ ...item, amount: (item.quantityMilli * item.unitPrice) / 1000 })) }
  const state = { gap }
  const server = heldServer({
    'PUT /quotes/4': () => {
      const put = server.sent('PUT', '/quotes/4').at(-1)?.body as Pick<Quote, 'items' | 'discount'>
      saved = { ...saved, ...put }
      return { body: saved }
    },
    'POST /quotes/4/send': () => ({ body: { ...saved, status: 'sent', shareToken: 'tok' } }),
    'POST /quotes/4/unneeded-items': { body: { unneeded: [] } },
    'GET /quotes/4/usual-items': { body: { quotes: 0, trades: [], items: [], unneeded, exclusions: [], lessons: [] } },
    'GET /quotes/4': () => ({ body: saved }),
    ...emptyListAnswers,
    'GET /cases/7/aircons': { body: { aircons } },
    'GET /cases/7/doors': { body: { doors } },
    'GET /cases/7/selections': { body: selections },
    'GET /cases/7/cash-gap': () => ({ body: state.gap }),
    'PUT /cases/7/installment-terms': { body: payments },
    'GET /cases/7/payments': { body: { ...payments, splitBase: { basis, total: 30000, ...(basis === 'contract' ? { signedVersion: 1 } : {}) } } },
    'GET /cases/7/estimates': { body: { estimates: [] } },
    'GET /cases/7/': { body: [] },
    'GET /cases/7': { body: { id: 7, name: '陳宅', clientName: '陳小姐', areaPing: 30 } },
    'GET /studio': { body: { name: '木光', phone: '0912', lineId: 'wood', bankAccount: '1' } },
    'GET /catalog': { body: [{ id: 9, trade: '空調', name: '分離式冷氣 2.8 kW', unit: '台', unitPrice: 32000, brandModel: '', unitCost: 0, useCount: 3 }] },
    'GET /link-states': { body: [] },
  })
  render(
    <MemoryRouter initialEntries={['/quotes/4']}>
      <Routes>
        <Route path="/quotes/:quoteId" element={<QuotePage />} />
      </Routes>
    </MemoryRouter>,
  )
  return { ...server, state, sends: () => server.sent('POST', '/quotes/4/send').length }
}

const pressSend = async () => fireEvent.click(await screen.findByRole('button', { name: '送給業主確認' }))
const checking = () => screen.findByRole('alert', { name: '傳之前對一次' })

describe('checking a quote once before sending it', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('sends right away when nothing is missing', async () => {
    const page = open({ aircons: [aircon], items: [ceiling, { ...ceiling, trade: '空調', name: '分離式冷氣', unit: '台', quantityMilli: 1000 }] })
    await pressSend()
    await waitFor(() => expect(page.sends()).toBe(1))
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('lists what the design lists have and the quote does not, in one place', async () => {
    const page = open({ aircons: [aircon, { ...aircon, id: 2, space: '客廳', coolingW: null }], doors: [door, { ...door, id: 2, finish: '' }], gap: gapOf(-120000) })
    await pressSend()
    const card = await checking()
    expect(within(card).getByRole('heading')).toHaveTextContent('傳之前對一次，有 3 件')
    expect(card).toHaveTextContent('室內門表還沒加進報價：房間門 2 樘還沒定，會影響價錢：主臥房間門的材質')
    expect(card).toHaveTextContent('冷氣配置表還沒加進報價：壁掛式 2.8 kW 1 台、壁掛式 1 台還沒定，會影響價錢：客廳壁掛式的大小')
    expect(card).toHaveTextContent('最多要先墊 NT$ 120,000')
    expect(within(card).getByRole('link', { name: '去定下來：冷氣配置表' })).toHaveAttribute('href', '/cases/7/aircons?quote=4')
    expect(within(card).getByRole('link', { name: '看整案還有什麼沒定 ›' })).toHaveAttribute('href', '/cases/7/final?quote=4')
    expect(page.sends()).toBe(0)
    fireEvent.click(within(card).getByRole('button', { name: '照樣傳' }))
    await waitFor(() => expect(page.sends()).toBe(1))
  })

  it('brings only the missing rows into the quote, then sends the saved quote', async () => {
    const handTyped = { ...ceiling, trade: '木作', name: '房間門', unit: '樘', quantityMilli: 1000 }
    const page = open({ aircons: [aircon], doors: [door], items: [ceiling, handTyped] })
    await pressSend()
    const card = await checking()
    expect(card).not.toHaveTextContent('室內門表')
    fireEvent.click(within(card).getByRole('button', { name: '從冷氣配置表加進報價' }))
    fireEvent.click(await screen.findByRole('button', { name: '加入 1 項' }))
    expect(within(card).getByRole('heading')).toHaveTextContent('都對好了')
    expect(page.sends()).toBe(0)
    fireEvent.click(within(card).getByRole('button', { name: '傳給業主' }))
    await waitFor(() => expect(page.sends()).toBe(1))
    const [put] = page.sent('PUT', '/quotes/4')
    expect((put.body as Quote).items.map(({ name, unitPrice, airconKind }) => [name, unitPrice, airconKind])).toEqual([
      ['天花板', 3000, undefined], ['房間門', 3000, undefined], ['分離式冷氣 2.8 kW', 32000, '壁掛式 2.8 kW'],
    ].sort((a, b) => (put.body as Quote).items.findIndex(({ name }) => name === a[0]) - (put.body as Quote).items.findIndex(({ name }) => name === b[0])))
  })

  it('remembers what this case does not need, and can take it back', async () => {
    const page = open({ aircons: [aircon] })
    await pressSend()
    const card = await checking()
    fireEvent.click(within(card).getByRole('button', { name: '這案不用再提：冷氣配置表' }))
    expect(within(card).getByRole('heading')).toHaveTextContent('都對好了')
    expect(await within(card).findByText('這案不會再提：冷氣配置表')).toBeInTheDocument()
    fireEvent.click(within(card).getByRole('button', { name: '復原' }))
    expect(await within(card).findByText(/冷氣配置表還沒加進報價/)).toBeInTheDocument()
    const keys = ['list:aircon:壁掛式2.8kw:1']
    await waitFor(() => expect(page.sent('POST', '/quotes/4/unneeded-items').map(({ body }) => body)).toEqual([{ keys, unneeded: true }, { keys, unneeded: false }]))
  })

  it('does not ask again in the next version, until the list grows', async () => {
    const page = open({ aircons: [aircon], unneeded: ['list:aircon:壁掛式2.8kw:1'] })
    await pressSend()
    await waitFor(() => expect(page.sends()).toBe(1))
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('asks again once the list has more of them', async () => {
    open({ aircons: [{ ...aircon, quantity: 2 }], unneeded: ['list:aircon:壁掛式2.8kw:1'] })
    await pressSend()
    expect(await checking()).toHaveTextContent('壁掛式 2.8 kW 2 台')
  })

  it('applies the best installment change in one tap and takes it back', async () => {
    const page = open({ gap: gapOf(-120000, [{ changes: [earlier], lowest: { on: '2027-01-20', amount: 0 } }]) })
    await pressSend()
    const card = await checking()
    expect(card).toHaveTextContent('第 2 期「木作完成」改成木作進場就請款：這樣就不用先墊')
    page.state.gap = gapOf(0)
    fireEvent.click(within(card).getByRole('button', { name: /^套用：/ }))
    expect(await within(card).findByText(/分期改好了/)).toBeInTheDocument()
    expect(within(card).getByRole('heading')).toHaveTextContent('都對好了')
    page.state.gap = gapOf(-120000)
    fireEvent.click(within(card).getByRole('button', { name: '復原' }))
    expect(await within(card).findByText(/最多要先墊/)).toBeInTheDocument()
    const bodies = page.sent('PUT', '/cases/7/installment-terms').map(({ body }) => (body as { changes: { before: { name: string } }[] }).changes[0].before.name)
    expect(bodies).toEqual(['木作完成', '木作進場'])
  })

  it('counts the advance from the amount being sent, not the amount before the discount', async () => {
    const page = open()
    fireEvent.change(await screen.findByLabelText(/優惠折讓/), { target: { value: '8000' } })
    const release = page.hold('PUT /quotes/4')
    await pressSend()
    page.state.gap = gapOf(-8000)
    expect(page.sent('GET', '/cases/7/cash-gap')).toHaveLength(0)
    release()
    expect(await checking()).toHaveTextContent('最多要先墊 NT$ 8,000')
    expect((page.sent('PUT', '/quotes/4')[0].body as Quote).discount).toBe(8000)
  })

  it('stops once more when fixing something makes a new gap, but not for what was already shown', async () => {
    const page = open({ aircons: [aircon], doors: [door] })
    await pressSend()
    const card = await checking()
    fireEvent.click(within(card).getByRole('button', { name: '從冷氣配置表加進報價' }))
    fireEvent.click(await screen.findByRole('button', { name: '加入 1 項' }))
    page.state.gap = gapOf(-20000)
    fireEvent.click(within(card).getByRole('button', { name: '照樣傳' }))
    expect(await within(card).findByText(/最多要先墊 NT\$ 20,000/)).toBeInTheDocument()
    expect(page.sends()).toBe(0)
    await waitFor(() => expect(within(card).getByRole('button', { name: '照樣傳' })).toBeEnabled())
    fireEvent.click(within(card).getByRole('button', { name: '照樣傳' }))
    await waitFor(() => expect(page.sends()).toBe(1))
  })

  it('leaves the lists and the split alone once a quote was signed', async () => {
    const page = open({ aircons: [aircon], gap: gapOf(-120000), basis: 'contract', version: 2 })
    expect(await screen.findByText('第 1 版已簽名，照樣有效。')).toBeInTheDocument()
    await pressSend()
    await waitFor(() => expect(page.sends()).toBe(1))
    expect(page.sent('GET', '/cases/7/cash-gap')).toHaveLength(0)
  })

  it('says which list did not load instead of sending unchecked', async () => {
    const page = open({ aircons: [aircon] })
    const recover = page.fail('GET /cases/7/aircons')
    await pressSend()
    expect(await screen.findByText('冷氣配置表沒載入，還沒檢查有沒有漏，所以還沒送出。')).toBeInTheDocument()
    expect(page.sends()).toBe(0)
    recover()
    fireEvent.click(screen.getByRole('button', { name: '再試一次' }))
    expect(await checking()).toHaveTextContent('冷氣配置表還沒加進報價')
  })

  it('links to the decided materials whose price difference is not in the quote', async () => {
    const sofa = { id: 3, caseId: 7, location: '客廳', item: '沙發', spec: '三人座', trade: '軟裝', status: 'confirmed', priceDelta: 12000, photoIds: [], confirmedAt: '2026-12-20T02:00:00Z', createdAt: '2026-12-18T02:00:00Z' } as unknown as Selection
    open({ selections: [sofa, { ...sofa, id: 4, item: '地毯', clientBuys: true }] })
    await pressSend()
    const card = await checking()
    expect(within(card).getAllByRole('listitem').filter((item) => item.querySelector('a') && !item.querySelector('li'))).toHaveLength(1)
    expect(within(card).getByRole('link', { name: /沙發/ })).toHaveAttribute('href', '/cases/7?tab=selections&open=3')
  })
})
