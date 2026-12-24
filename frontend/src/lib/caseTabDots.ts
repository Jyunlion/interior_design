import type { Case, CaseSummary } from '../api/types.ts'
import type { CaseTabKey, QuoteView, SiteView } from './caseTabs.ts'
import { materialOrderAlertCount } from './materialOrders.ts'
import { selectionsToOrderCount } from './todayTasks.ts'

const attention = '需要處理'

type Dot = [count: number | undefined, label: (count: number) => string]

function firstDot(dots: Dot[]): string {
  const [count, label] = dots.find(([count]) => (count ?? 0) > 0) ?? []
  return count && label ? label(count) : ''
}

const quoteDots = (s: CaseSummary): Dot[] => [
  [(s.openQuoteQuestions ?? 0) + (s.openContractQuestions ?? 0), (count) => `業主簽名前的提問 ${count} 則待回覆`],
  [s.pendingChangeTotal === 0 ? 0 : 1, () => attention],
]

const tabDots: Record<CaseTabKey, (summary: CaseSummary) => Dot[]> = {
  design: (s) => [
    [s.openAgreementQuestions, (count) => `業主對設計委託的提問 ${count} 則待回覆`],
    [(s.proposalsAsked?.length ?? 0) + (s.listsAsked?.length ?? 0), (count) => `業主請你修改 ${count} 份`],
    [(s.needsToReview ?? 0) + (s.outletsToReview ?? 0) + (s.cabinetsToReview ?? 0) + (s.sizesToReview ?? 0), (count) => `業主的補充 ${count} 項還沒看過`],
    [s.clientItemsDue, (count) => `業主自備品 ${count} 項快到期`],
    [materialOrderAlertCount(s), (count) => `材料到貨要追 ${count} 項`],
    [selectionsToOrderCount(s), (count) => `選材該下訂 ${count} 項`],
    [s.pendingSelections, () => '有待業主確認的選材'],
  ],
  quotes: quoteDots,
  payments: (s) => [
    [s.pendingTransferReports, () => '業主已回報匯款，待確認'],
    [s.pendingCrewClaims, (count) => `師傅請款 ${count} 筆待核對`],
    [s.overduePaymentsCount, () => attention],
    [s.overdueDeposits, () => attention],
  ],
  site: (s) => [
    [s.openCrewIssues, (count) => `師傅回報現場問題 ${count} 件待處理`],
    [s.openCrewRequests, (count) => `師傅要的東西 ${count} 項待處理`],
  ],
  punch: (s) => [[s.openPunchItems, () => attention]],
}

export function tabDotLabel({ summary }: Case, key: CaseTabKey): string {
  return firstDot(tabDots[key](summary))
}

export function quoteViewDot({ summary }: Case, view: QuoteView): string {
  const [questions, changes] = quoteDots(summary)
  return firstDot([view === 'quotes' ? questions : changes]) && (view === 'quotes' ? '有業主的提問' : '有待簽的變更單')
}

export function siteViewDot({ summary }: Case, view: SiteView): string {
  return view === 'schedule' && (summary.openCrewIssues ?? 0) > 0 ? '有待處理的現場問題' : ''
}
