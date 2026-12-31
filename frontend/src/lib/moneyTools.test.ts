import { describe, expect, it } from 'vitest'
import type { FeaturesInUse } from '../api/types.ts'
import { dueMoneyTools, moneyToolGroups, splitMoneyTools, taxFilingDue } from './moneyTools.ts'

const allUsed: FeaturesInUse = { vendors: true, cashFlow: true, yearGoal: true, yearSummary: true, studioCosts: true, payees: true, todoTemplates: true }
const titlesIn = (tools: { title: string }[]) => tools.map(({ title }) => title)

describe('money tools', () => {
  it('sets aside the tools without data, drops a group left empty, and keeps a single one in place', () => {
    const groups = moneyToolGroups(false)
    const fresh = splitMoneyTools(groups, { vendors: false, cashFlow: false, yearGoal: false, yearSummary: false, studioCosts: false, payees: false, todoTemplates: false })
    expect(fresh.shown.map(({ title, tools }) => [title, titlesIn(tools)])).toEqual([
      ['平常用', ['對帳', '師傅通訊錄']],
      ['看賺多少', ['月報']],
    ])
    expect(titlesIn(fresh.unused)).toEqual(['材料行月結', '現金流', '今年賺到哪了', '年度總表', '工作室開銷', '付款對象'])
    expect(splitMoneyTools(groups, { ...allUsed, studioCosts: false })).toEqual({ shown: groups, unused: [] })
  })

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
