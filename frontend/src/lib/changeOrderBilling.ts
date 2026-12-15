import type { ChangeOrderBilling, ChangeOrderBillingPeriod, ChangeOrderStatus } from '../api/types.ts'

function periodText(period: ChangeOrderBillingPeriod): string {
  return /^第\s*\d+\s*期/.test(period.name) ? period.name : `第 ${period.number} 期（${period.name}）`
}

export function changeOrderBillingText(total: number, status: ChangeOrderStatus, billing: ChangeOrderBilling | undefined): string {
  if (!billing || total === 0 || status === 'rejected') {
    return ''
  }
  const periods = billing.periods.map(periodText).join('、')
  if (total > 0) {
    if (billing.merged) {
      return `這筆追加已併入${periods}請款`
    }
    return billing.newPeriod ? `同意後這筆追加會另外新增一期「${billing.periods[0]?.name ?? ''}」請款` : `同意後這筆追加會併入${periods}請款`
  }
  if (billing.merged) {
    return `這筆減少已從${periods}扣除`
  }
  return periods ? `同意後這筆減少會從${periods}扣除` : '各期都已請款，同意後這筆減少會在結算時扣除'
}
