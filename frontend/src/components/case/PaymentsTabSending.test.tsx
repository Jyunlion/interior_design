import { fireEvent, render as renderPlain, screen, waitFor, within } from '@testing-library/react'
import type { ReactElement } from 'react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Case, LinkState, PaymentMilestone, Payments } from '../../api/types.ts'
import PaymentsTab from './PaymentsTab.tsx'

const now = '2026-12-23T02:00:00Z'
const caseData = { id: 4, name: '王宅', clientName: '王小姐', summary: { contractTotal: 1000000, paidTotal: 0 } } as Case
const ready = { kind: 'accepted' as const, metOn: '2026-12-22', ready: true }

function period(id: number, name: string, amount: number, extra: Partial<PaymentMilestone> = {}): PaymentMilestone {
  return { id, caseId: 4, position: id, name, amount, requestedAt: null, paidAt: null, paidRecordedAt: null, paidAmount: 0, receiptNo: '', status: 'pending', shareToken: '', adjustments: [], ...extra }
}

const requested = (requestedAt: string): Partial<PaymentMilestone> => ({ status: 'requested', requestedAt, dueOn: '2026-12-30', shareToken: 'tok' })

const woodwork = (extra: Partial<PaymentMilestone> = {}) => period(2, '木作完工', 475833, { label: '工程款（木作完工）', ...requested('2026-12-22T02:00:00Z'), ...extra })
const designFee = (extra: Partial<PaymentMilestone> = {}) => period(9, '設計費', 50000, { kind: 'design', trigger: ready, ...extra })

function stubPayments(initial: Partial<Payments>, { bankAccount = '012', opens = [] as LinkState[] } = {}) {
  let payments = { milestones: [], suggested: [], designFees: [], advances: [], unbilledAdvances: [], triggerTrades: [], ...initial } as Payments
  const patch = (id: number, extra: Partial<PaymentMilestone>) => {
    const apply = (list: PaymentMilestone[]) => list.map((m) => (m.id === id ? { ...m, ...extra } : m))
    payments = { ...payments, milestones: apply(payments.milestones), designFees: apply(payments.designFees), advances: apply(payments.advances) }
    return [...payments.milestones, ...payments.designFees, ...payments.advances].find((m) => m.id === id)
  }
  const answer = (url: string, method: string): unknown => {
    const id = Number(url.split('/payments/')[1]?.split('/')[0])
    if (method === 'POST' && url.endsWith('/request')) {
      return patch(id, { status: 'requested', requestedAt: now, dueOn: '2026-12-30', shareToken: `tok${id}`, trigger: undefined })
    }
    if (method === 'POST' && url.endsWith('/paid')) {
      return patch(id, { status: 'paid', paidAt: now, paidAmount: 475833, shareToken: 'receipt' })
    }
    if (url.endsWith('/studio')) {
      return { name: '林設計', phone: '02-1234', lineId: '', bankAccount }
    }
    return url.endsWith('/link-states') ? opens : url.endsWith('/quotes') ? [] : payments
  }
  vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) =>
    Promise.resolve(new Response(JSON.stringify(answer(String(input), init?.method ?? 'GET')), { status: 200, headers: { 'Content-Type': 'application/json' } })),
  ))
}

function render(tab: ReactElement) {
  return renderPlain(tab, { wrapper: MemoryRouter })
}

const seenWoodwork = [{ kind: 'payment', targetId: 2, sentAt: now, firstOpenedAt: now, lastOpenedAt: now, openCount: 1 }] as LinkState[]
const greenSends = () => [...document.querySelectorAll('a.button--line')].map((link) => (link.getAttribute('aria-label') ?? link.textContent ?? '').replaceAll('\u00a0', ' '))
const openStage = async (name: string) => fireEvent.click(await screen.findByRole('button', { name: new RegExp(`^${name.replaceAll(/[\\()+]/g, '\\$&')}`), expanded: false }))
const link = (name: RegExp) => screen.getByRole('link', { name })
const neverSent = /^傳到 LINE：工程款（木作完工）\sNT\$\s475,833$/

const solid = () => [...document.querySelectorAll('.button--primary, .button--line')].map((button) => (button.getAttribute('aria-label') ?? button.textContent ?? '').replaceAll('\u00a0', ' '))

describe('one main action for the opened installment', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: new Date(now) }))

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  const report = { id: 7, amount: 475833, transferredOn: '2026-12-22', accountLast5: '', note: '', reportedBy: '王小姐', reportedAt: now }
  const seen = [{ kind: 'payment', targetId: 2, firstOpenedAt: now, lastOpenedAt: now, openCount: 1 }] as LinkState[]

  it.each<[string, Partial<Payments>, string[]]>([
    ['recording the money while the client has the link', { milestones: [woodwork()] }, ['記錄收款']],
    ['sending while the link has not gone out', { milestones: [woodwork(requested(now))] }, ['傳到 LINE：工程款（木作完工） NT$ 475,833']],
    ['checking the transfer the client reported', { milestones: [woodwork({ transferReports: [report] })] }, ['確認收款']],
    ['the bottom request when another period is due', { milestones: [woodwork()], designFees: [designFee()] }, ['請款：設計費 NT$ 50,000']],
  ])('leads to %s', async (_action, payments, expected) => {
    stubPayments(payments, { opens: expected[0] === '記錄收款' ? seen : [] })
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)
    await waitFor(() => expect(solid()).toEqual(expected))
  })
})

describe('one send button after a payment request', () => {
  const revealed: string[] = []

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(now) })
    revealed.length = 0
    Element.prototype.scrollIntoView = function reveal(this: Element) {
      revealed.push(this.querySelector('.group__title')?.textContent ?? this.className)
    }
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    localStorage.clear()
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
  })

  it('stays on the design fee after skipping the bank account, and only the design fee can be sent in green', async () => {
    stubPayments({ milestones: [woodwork()], designFees: [designFee()] }, { bankAccount: '' })
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)

    fireEvent.click(await screen.findByRole('button', { name: /^請款：設計費/ }))
    fireEvent.click(await screen.findByRole('button', { name: '先不填，照樣傳' }))
    await waitFor(() => expect(greenSends()).toEqual(['傳到 LINE：設計費 NT$ 50,000']))
    await waitFor(() => expect(revealed.at(-1)).toBe('設計費'))
    await openStage('工程款（木作完工）')
    expect(link(neverSent)).toHaveClass('button--secondary')
    expect(screen.queryAllByRole('link', { name: /設計費\sNT\$\s50,000$/ })).toHaveLength(1)
  })

  it.each([
    ['an advance', { advances: [period(7, '代墊款', 6000, { kind: 'advance' })] }, () => openStage('代墊款'), '請款這期：代墊款', '傳到 LINE：代墊款 NT$ 6,000', '代墊款'],
    ['a period with a change order', { milestones: [woodwork(), period(3, '追加 #1 吊櫃', 52000, { trigger: ready })] }, () => openStage('工程款（木作完工）'), /^請款：追加 #1 吊櫃/, '傳到 LINE：追加 #1 吊櫃 NT$ 52,000', '追加 #1 吊櫃'],
  ])('does the same for %s', async (_kind, payments, showStage, ask, sends, title) => {
    stubPayments({ milestones: [woodwork()], ...payments })
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)
    await showStage()
    fireEvent.click(await screen.findByRole('button', { name: ask }))
    await waitFor(() => expect(greenSends()).toEqual([sends]))
    await waitFor(() => expect(revealed.at(-1)).toBe(title))
    expect(link(neverSent)).toBeInTheDocument()
  })

  it('offers one combined message for several periods and none of them on its own', async () => {
    stubPayments({ milestones: [woodwork(), period(3, '油漆完工', 120000, { trigger: ready })], designFees: [designFee()] })
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)
    fireEvent.click(await screen.findByRole('button', { name: /^王宅一起請款（2 期）NT\$\s170,000$/ }))
    fireEvent.click(await screen.findByRole('button', { name: '確定請款 2 期' }))
    expect(await screen.findByText(/^已請款 2 期，共 NT\$ 170,000/)).toBeInTheDocument()
    expect(screen.getByText('設計費、油漆完工')).toBeInTheDocument()
    await openStage('油漆完工')
    expect(greenSends()).toEqual(['傳到 LINE：2 期請款'])
    expect(screen.queryByRole('link', { name: /^傳到 LINE：(油漆完工|設計費)/ })).toBeNull()
    const painted = within(document.getElementById('payment-3')!)
    expect(painted.queryByRole('button', { name: '複製文字' })).toBeNull()
    expect(painted.getByRole('button', { name: /^2 期同一則/ })).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: '完成' }))
    expect(greenSends()).toEqual([])
    expect(link(/^傳到 LINE：油漆完工/)).toHaveClass('button--secondary')
  })

  it('still offers the one combined message after leaving without sending it', async () => {
    const askedToday = { ...requested(now), trigger: undefined }
    stubPayments({ milestones: [woodwork(), period(3, '油漆完工', 120000, { ...askedToday, shareToken: 'tok3' })], designFees: [designFee({ ...askedToday, shareToken: 'tok9' })] }, { opens: seenWoodwork })
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)
    await waitFor(() => expect(greenSends()).toEqual(['傳到 LINE：2 期請款']))
    const text = new URL((link(/^傳到 LINE：2 期請款/) as HTMLAnchorElement).href).searchParams.get('text') ?? ''
    expect(text).toContain('以下 2 期一起請款，共 NT$ 170,000：')
    expect(text).toContain('連同其他還沒付的，這次共要付 NT$ 645,833')
    fireEvent.click(link(/^傳到 LINE：2 期請款/))
    await openStage('油漆完工')
    expect(screen.queryByRole('link', { name: /^傳到 LINE：油漆完工/ })).toBeNull()
  })

  it('still asks and requests a later period after several were requested together', async () => {
    const waiting = period(4, '木作進場', 96000, { trigger: { kind: 'trade_start', trade: '木作', ready: false } })
    stubPayments({ milestones: [period(3, '簽約', 81000, { trigger: ready }), waiting, period(5, '完工驗收', 72000, { trigger: ready })] })
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)
    fireEvent.click(await screen.findByRole('button', { name: /^王宅一起請款（2 期）/ }))
    fireEvent.click(await screen.findByRole('button', { name: '確定請款 2 期' }))
    await screen.findByText(/^已請款 2 期/)
    await openStage('木作進場')
    fireEvent.click(await screen.findByRole('button', { name: '請款這期：木作進場' }))
    const anyway = await screen.findByRole('button', { name: /^仍要請款/ })
    await waitFor(() => expect(anyway).toBeEnabled(), { timeout: 2000 })
    fireEvent.click(anyway)
    await waitFor(() => expect(greenSends()).toEqual(['傳到 LINE：木作進場 NT$ 96,000']))
  })

  it('keeps the period requested today in green after reloading until it is sent', async () => {
    stubPayments({ milestones: [woodwork()], designFees: [designFee({ ...requested(now), trigger: undefined })] })
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)
    const send = await screen.findByRole('link', { name: /^傳到 LINE：設計費\sNT\$\s50,000$/ })
    expect(greenSends()).toHaveLength(1)
    fireEvent.click(send)
    expect(greenSends()).toEqual([])
  })

  it('puts two periods requested one after the other today into one message', async () => {
    const earlier = woodwork(requested('2026-12-23T01:00:00Z'))
    stubPayments({ milestones: [earlier], designFees: [designFee({ ...requested(now), trigger: undefined })] })
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)
    await waitFor(() => expect(greenSends()).toEqual(['傳到 LINE：2 期請款']))
  })

  it('leaves no green button for a period the client has opened, an older one or an overdue one', async () => {
    const opens = [{ kind: 'payment', targetId: 9, firstOpenedAt: now, lastOpenedAt: now, openCount: 1 }] as LinkState[]
    const partial = period(3, '油漆完工', 300000, { ...requested('2026-12-01T00:00:00Z'), status: 'overdue', paidAmount: 120000 })
    stubPayments({ milestones: [woodwork(), partial], designFees: [designFee({ ...requested(now), trigger: undefined })] }, { opens })
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)
    expect(await screen.findByRole('link', { name: /^提醒：油漆完工\sNT\$\s180,000$/ })).toHaveClass('button--secondary')
    await waitFor(() => expect(greenSends()).toEqual([]))
    await openStage('設計費')
    expect(link(/^再傳一次：設計費/)).toBeInTheDocument()
  })

  it('hands the green button to a receipt once another period is paid', async () => {
    stubPayments({ milestones: [woodwork()], designFees: [designFee()] })
    render(<PaymentsTab caseData={caseData} onChanged={() => undefined} />)
    fireEvent.click(await screen.findByRole('button', { name: /^請款：設計費/ }))
    await waitFor(() => expect(greenSends()).toEqual(['傳到 LINE：設計費 NT$ 50,000']))
    await openStage('工程款（木作完工）')
    fireEvent.click(screen.getAllByRole('button', { name: '記錄收款' })[1])
    fireEvent.click(screen.getByRole('button', { name: '確認收款' }))
    await waitFor(() => expect(greenSends()).toEqual(['傳收據到 LINE：工程款（木作完工） NT$ 475,833']))
    expect(link(/^傳到 LINE：設計費/)).toBeInTheDocument()
  })
})
