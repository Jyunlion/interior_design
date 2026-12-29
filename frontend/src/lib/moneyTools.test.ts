import { describe, expect, it } from 'vitest'
import { dueMoneyTools, moneyToolGroups, taxFilingDue } from './moneyTools.ts'

describe('money tools', () => {
  it('asks for the business tax only while it can be filed, for the two months before', () => {
    expect(taxFilingDue('2026-11-01')).toEqual({ to: '/money/tax?period=2026-09', title: '申報 9–10 月營業稅', deadline: '11/15 前' })
    expect(taxFilingDue('2027-01-15')).toEqual({ to: '/money/tax?period=2026-11', title: '申報 11–12 月營業稅', deadline: '1/15 前' })
    expect(taxFilingDue('2026-11-16')).toBeNull()
    expect(taxFilingDue('2026-12-01')).toBeNull()
  })

  it('puts what has a deadline first, and offers the year end check from November to February', () => {
    expect(dueMoneyTools('2027-01-05', true).map(({ title }) => title)).toEqual(['申報 11–12 月營業稅', '年底結帳檢查（2026）'])
    expect(dueMoneyTools('2027-01-05', false).map(({ title }) => title)).toEqual(['年底結帳檢查（2026）'])
    expect(dueMoneyTools('2026-12-29', true)).toEqual([{ to: '/money/year-end?year=2026', title: '年底結帳檢查（2026）' }])
    expect(dueMoneyTools('2026-06-20', true)).toEqual([])
  })

  it('leaves the business tax out for a studio that issues no invoices', () => {
    const titles = (issuesInvoices: boolean) => moneyToolGroups(issuesInvoices).flatMap(({ tools }) => tools.map(({ title }) => title))
    expect(titles(true)).toHaveLength(10)
    expect(titles(false)).toEqual(titles(true).filter((title) => title !== '營業稅'))
  })
})
