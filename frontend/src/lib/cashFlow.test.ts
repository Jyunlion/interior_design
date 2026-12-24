import { afterEach, describe, expect, it } from 'vitest'
import type { CashFlowItem, CashFlowWeek } from '../api/types.ts'
import {
  firstShortfall,
  itemLink,
  itemNote,
  loadOpeningBalance,
  lowestBalance,
  openingBalanceKey,
  openingBalanceOf,
  outgoingParts,
  saveOpeningBalance,
  weekBalances,
  weekLabel,
} from './cashFlow.ts'

const item = (overrides: Partial<CashFlowItem>): CashFlowItem => ({
  on: '2026-12-09',
  originalOn: '2026-12-09',
  direction: 'in',
  kind: 'receivable',
  estimated: false,
  overdue: false,
  caseId: 1,
  caseName: '林宅',
  label: '第 1 期',
  amount: 100000,
  ...overrides,
})

const weeks: CashFlowWeek[] = [
  { start: '2026-12-07', end: '2026-12-13', confirmedIn: 100000, estimatedIn: 0, confirmedOut: 30000, estimatedOut: 0, items: [item({})] },
  {
    start: '2026-12-14',
    end: '2026-12-20',
    confirmedIn: 0,
    estimatedIn: 50000,
    confirmedOut: 0,
    estimatedOut: 150000,
    items: [item({ kind: 'milestone', estimated: true }), item({ kind: 'crew', direction: 'out', estimated: true })],
  },
  { start: '2026-12-21', end: '2026-12-27', confirmedIn: 80000, estimatedIn: 0, confirmedOut: 0, estimatedOut: 0, items: [] },
]

describe('weekBalances', () => {
  it('runs the balance from the opening amount, with or without estimates', () => {
    const all = weekBalances(weeks, 0, 'all')
    expect(all.map((row) => row.balance)).toEqual([70000, -30000, 50000])
    expect(all[1].net).toBe(-100000)
    expect(firstShortfall(all)?.week.start).toBe('2026-12-14')
    expect(lowestBalance(all)).toBe(-30000)

    const confirmed = weekBalances(weeks, 0, 'confirmed')
    expect(confirmed.map((row) => row.balance)).toEqual([70000, 70000, 150000])
    expect(confirmed[1].items).toEqual([])
    expect(firstShortfall(confirmed)).toBeNull()

    expect(firstShortfall(weekBalances(weeks, 40000, 'all'))).toBeNull()
  })
})

describe('outgoingParts', () => {
  it('sums what the week pays by where the number comes from', () => {
    const parts = outgoingParts([
      item({ kind: 'receivable' }),
      item({ kind: 'payable', direction: 'out', amount: 25000 }),
      item({ kind: 'crew', direction: 'out', estimated: true, amount: 74000 }),
      item({ kind: 'crew_agreed', direction: 'out', estimated: true, amount: 2000 }),
      item({ kind: 'material', direction: 'out', estimated: true, amount: 6000 }),
    ])
    expect(parts.map((part) => part.replace(/\s/g, ' '))).toEqual(['確定要付：已記還沒付 NT$ 25,000', '估計要付：照報價成本估 NT$ 80,000、談好的工錢 NT$ 2,000'])
    expect(outgoingParts([item({})])).toEqual([])
  })
})

describe('labels', () => {
  it('formats weeks and explains each line', () => {
    expect(weekLabel(weeks[0])).toBe('12/7–12/13')
    expect(itemNote(item({ overdue: true, originalOn: '2026-12-07' }))).toBe('逾期（原應 12/7 收）')
    expect(itemNote(item({ kind: 'deposit', overdue: true, originalOn: '2026-11-25' }))).toBe('押金逾期未退（原預計 11/25 退）')
    expect(itemNote(item({ kind: 'deposit', originalOn: '2026-12-20', on: '2026-12-20' }))).toBe('押金預計退還')
    expect(itemLink(item({ kind: 'deposit', caseId: 3 }))).toBe('/cases/3?tab=deposits')
    expect(itemNote(item({ kind: 'payable', direction: 'out', originalOn: '2026-11-30' }))).toBe('11/30 的支出還沒付')
    expect(itemNote(item({ kind: 'payable', direction: 'out', overdue: true, expectedPay: true, originalOn: '2026-12-05' }))).toBe('原預計 12/5 付，還沒付')
    expect(itemNote(item({ kind: 'payable', direction: 'out', expectedPay: true, originalOn: '2026-12-20', on: '2026-12-20' }))).toBe('預計付款日')
    expect(itemNote(item({ kind: 'milestone', estimated: true, originalOn: '2026-11-01', on: '2026-12-16' }))).toBe('預計 11/1 該請款，今天請款約一週後收')
    expect(itemNote(item({ kind: 'milestone', estimated: true, originalOn: '2027-01-30', on: '2027-02-06' }))).toBe('預計 1/30 請款，約一週後收')
    expect(itemNote(item({ kind: 'billing_ready', estimated: true, originalOn: '2026-12-10', on: '2026-12-18' }))).toBe('12/10 已達請款條件，今天請款約一週後收')
    expect(itemLink({ caseId: 3, kind: 'billing_ready' })).toBe('/cases/3?tab=payments')
    const outgoing = (kind: CashFlowItem['kind'], overrides: Partial<CashFlowItem> = {}) =>
      itemNote(item({ kind, direction: 'out', estimated: true, originalOn: '2026-12-16', on: '2026-12-16', ...overrides }))
    expect(outgoing('crew')).toBe('照報價成本估，12/16 完工後付')
    expect(outgoing('material')).toBe('照報價成本估，12/16 到貨後付')
    expect(outgoing('crew_claim')).toBe('師傅請款待核對，預計 12/16 付')
    expect(outgoing('crew_claim', { on: '2026-12-20' })).toBe('師傅請款待核對，原本 12/16 前該付')
    expect(outgoing('crew_agreed', { payAt: 'entry' })).toBe('談好的工錢，12/16 進場付')
    expect(outgoing('crew_agreed', { payAt: 'finish', paymentNote: '看進度付' })).toBe('談好的工錢，12/16 完工後付，發包單寫「看進度付」，先全排在完工日')
    expect(outgoing('crew_agreed', { payAt: 'finish', on: '2026-12-20' })).toBe('談好的工錢，12/16 完工該付，還沒付清')
    expect(outgoing('crew_agreed', { payAt: 'acceptance' })).toBe('談好的工錢，預計 12/16 驗收後付')
    expect(outgoing('crew_agreed', { payAt: 'acceptance', on: '2026-12-20' })).toBe('談好的工錢，12/16 驗收後該付，還沒付清')
    expect(itemLink({ caseId: 3, kind: 'crew_claim' })).toBe('/cases/3?tab=expenses#crew-claims')
    expect(itemLink({ caseId: 3, kind: 'crew_agreed' })).toBe('/cases/3?tab=schedule')
    expect(itemLink({ caseId: 3, kind: 'material' })).toBe('/cases/3?tab=selections#material-orders')
    expect(itemNote(item({ kind: 'retention' }))).toBe('保留款到期')
    expect(itemLink({ caseId: 3, kind: 'payable' })).toBe('/cases/3?tab=expenses')
    expect(itemLink({ caseId: 3, kind: 'crew' })).toBe('/cases/3?tab=schedule')
    expect(itemLink({ caseId: 3, kind: 'retention' })).toBe('/cases/3?tab=payments')
    expect(itemLink({ caseId: 3, kind: 'client_refund' })).toBe('/cases/3/settlement')
    expect(itemNote(item({ kind: 'client_refund', direction: 'out' }))).toBe('溢收還沒退給業主')
  })
})

describe('opening balance', () => {
  afterEach(() => localStorage.clear())

  it('keeps the balance on this device only and accepts negatives', () => {
    expect(loadOpeningBalance()).toBe('')
    saveOpeningBalance(' 120,000 ')
    expect(localStorage.getItem(openingBalanceKey)).toBe('120,000')
    expect(openingBalanceOf(loadOpeningBalance())).toBe(120000)
    expect(openingBalanceOf('-5000')).toBe(-5000)
    expect(openingBalanceOf('')).toBe(0)
    expect(openingBalanceOf('abc')).toBeNull()
    saveOpeningBalance('')
    expect(localStorage.getItem(openingBalanceKey)).toBeNull()
  })
})
