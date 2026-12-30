import { act, render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { CrewStatementClaim, CrewStatementEntry, CrewStatementShare } from '../../api/types.ts'
import CrewStatementView from './CrewStatementView.tsx'

const claim: CrewStatementClaim = { caseName: '林宅', claimedOn: '2026-12-10', amount: 12000, description: '木作', status: 'pending', returnReason: '', resubmitted: false }
const entry: CrewStatementEntry = { spentOn: '2026-12-01', trade: '木作', note: '尾款', amount: 15000, paid: false, paidOn: '', claimedOn: '2026-11-28', expectedPayOn: '', dueOn: '2027-01-05' }
const paid = { ...entry, amount: 40000, paid: true, paidOn: '2026-12-03', dueOn: undefined }

function show(claims: CrewStatementClaim[], cases: CrewStatementShare['statement']['cases'] = []) {
  const sum = (key: 'paid' | 'unpaid') => cases.reduce((total, item) => total + item[key], 0)
  const { container } = render(<CrewStatementView statement={{ crewName: '阿木', cases, paidTotal: sum('paid'), unpaidTotal: sum('unpaid'), claims, fingerprint: '' }} />)
  return container
}

const linCase = { caseName: '林宅', entries: [entry, paid], paid: 40000, unpaid: 15000 }

describe('CrewStatementView', () => {
  it('starts with one tape of paid, unpaid and being checked', () => {
    show([claim, { ...claim, amount: 8000 }, { ...claim, amount: 500, status: 'returned' }], [linCase])
    expect(within(screen.getByRole('region', { name: '合計' })).getAllByRole('definition').map((each) => each.textContent)).toEqual(['NT$ 40,000', 'NT$ 15,000', 'NT$ 20,000'])
  })

  it('says nothing about checking when no claim is waiting', () => {
    expect(show([{ ...claim, status: 'returned' }])).not.toHaveTextContent('核對')
  })

  it('writes the state once, in the group title', () => {
    const container = show([claim, claim, claim])
    expect(screen.getByRole('heading', { name: '核對中 3 筆 NT$ 36,000' })).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: /^核對中/ })).getAllByRole('listitem')).toHaveLength(3)
    expect(container.textContent?.match(/核對/g)).toHaveLength(2)
  })

  it('keeps the reason of a returned claim in sight', () => {
    show([{ ...claim, status: 'returned', returnReason: '少一張照片' }])
    expect(within(screen.getByRole('region', { name: /^退回，要您修改 1 筆/ })).getByText('少一張照片')).toBeVisible()
  })

  it('folds what is paid and opens everything for printing', () => {
    const container = show([claim], [linCase])
    const open = () => [...container.querySelectorAll('details')].map((each) => each.open)
    expect(screen.getByRole('region', { name: '已付 1 筆' }).querySelector('details')?.open).toBe(false)
    expect(open()).not.toContain(true)
    act(() => void window.dispatchEvent(new Event('beforeprint')))
    expect(open()).not.toContain(false)
    act(() => void window.dispatchEvent(new Event('afterprint')))
    expect(open()).not.toContain(true)
  })

  it('still tells how much each case came to', () => {
    show([], [linCase, { caseName: '陳宅', entries: [{ ...paid, amount: 3000 }], paid: 3000, unpaid: 0 }])
    const rows = within(screen.getByRole('region', { name: '各案合計' })).getAllByRole('listitem', { hidden: true })
    expect(rows.map((row) => row.textContent)).toEqual(['林宅已付 NT$ 40,000未付 NT$ 15,000', '陳宅已付 NT$ 3,000'])
  })
})
