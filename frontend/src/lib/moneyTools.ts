import type { FeaturesInUse } from '../api/types.ts'
import { defaultTaxPeriod } from './taxPeriod.ts'
import { defaultYearEndYear, showYearEndEntry } from './yearEndCheck.ts'

export type MoneyTool = { to: string; title: string; feature?: keyof FeaturesInUse }

export type DueTool = Pick<MoneyTool, 'to' | 'title'> & { deadline?: string }

export type MoneyToolGroup = { title: string; tools: MoneyTool[] }

export function moneyToolGroups(issuesInvoices: boolean): MoneyToolGroup[] {
  return [
    {
      title: '平常用',
      tools: [
        { to: '/money/reconcile', title: '對帳' },
        { to: '/money/vendors', title: '材料行月結', feature: 'vendors' },
        { to: '/money/cash-flow', title: '現金流', feature: 'cashFlow' },
        { to: '/crews', title: '師傅通訊錄' },
      ],
    },
    {
      title: '看賺多少',
      tools: [
        { to: '/money/goal', title: '今年賺到哪了', feature: 'yearGoal' },
        { to: '/money/report', title: '月報' },
        { to: '/money/year', title: '年度總表', feature: 'yearSummary' },
        { to: '/money/studio-costs', title: '工作室開銷', feature: 'studioCosts' },
      ],
    },
    {
      title: '報稅',
      tools: [...(issuesInvoices ? [{ to: '/money/tax', title: '營業稅' }] : []), { to: '/money/payees', title: '付款對象', feature: 'payees' }],
    },
  ]
}

const fewestToFold = 2

export function splitMoneyTools(groups: MoneyToolGroup[], used: FeaturesInUse): { shown: MoneyToolGroup[]; unused: MoneyTool[] } {
  const isUnused = ({ feature }: MoneyTool) => feature !== undefined && !used[feature]
  const unused = groups.flatMap(({ tools }) => tools.filter(isUnused))
  if (unused.length < fewestToFold) {
    return { shown: groups, unused: [] }
  }
  const shown = groups.map(({ title, tools }) => ({ title, tools: tools.filter((tool) => !isUnused(tool)) }))
  return { shown: shown.filter(({ tools }) => tools.length > 0), unused }
}

export function taxFilingDue(today: string): DueTool | null {
  const month = Number(today.slice(5, 7))
  if (month % 2 === 0 || Number(today.slice(8, 10)) > 15) {
    return null
  }
  const period = defaultTaxPeriod(today)
  const start = Number(period.slice(5, 7))
  return { to: `/money/tax?period=${period}`, title: `申報 ${start}–${start + 1} 月營業稅`, deadline: `${month}/15 前` }
}

export function dueMoneyTools(today: string, issuesInvoices: boolean): DueTool[] {
  const tax = issuesInvoices ? taxFilingDue(today) : null
  const year = defaultYearEndYear(today)
  return [...(tax ? [tax] : []), ...(showYearEndEntry(today) ? [{ to: `/money/year-end?year=${year}`, title: `年底結帳檢查（${year}）` }] : [])]
}
