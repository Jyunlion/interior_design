export const caseTabs = [
  { key: 'quotes', label: '報價' },
  { key: 'changes', label: '變更會議' },
  { key: 'payments', label: '帳務' },
  { key: 'site', label: '工地' },
  { key: 'punch', label: '驗收' },
] as const

export type CaseTabKey = (typeof caseTabs)[number]['key']

export const siteViews = [
  { key: 'logs', label: '施工日誌' },
  { key: 'schedule', label: '工班排程' },
  { key: 'selections', label: '選材' },
  { key: 'documents', label: '圖面' },
] as const

export type SiteView = (typeof siteViews)[number]['key']

export const quoteViews = [
  { key: 'quotes', label: '報價單' },
  { key: 'design-agreement', label: '設計委託' },
  { key: 'proposals', label: '設計提案' },
  { key: 'design-steps', label: '設計時程' },
] as const

export type QuoteView = (typeof quoteViews)[number]['key']

export const changeViews = [
  { key: 'changes', label: '變更單' },
  { key: 'meetings', label: '會議紀錄' },
] as const

export type ChangeView = (typeof changeViews)[number]['key']

export const moneyViews = [
  { key: 'payments', label: '業主請款' },
  { key: 'expenses', label: '支出' },
  { key: 'deposits', label: '押金' },
] as const

export type MoneyView = (typeof moneyViews)[number]['key']

export type CaseTabState = { tab: CaseTabKey; siteView: SiteView; moneyView: MoneyView; changeView: ChangeView; quoteView: QuoteView }

const defaultViews = { siteView: 'logs', moneyView: 'payments', changeView: 'changes', quoteView: 'quotes' } as const

export function resolveCaseTab(param: string | null): CaseTabState {
  const view = siteViews.find((v) => v.key === param)
  if (view) {
    return { ...defaultViews, tab: 'site', siteView: view.key }
  }
  if (param === 'expenses' || param === 'deposits') {
    return { ...defaultViews, tab: 'payments', moneyView: param }
  }
  if (param === 'meetings') {
    return { ...defaultViews, tab: 'changes', changeView: param }
  }
  if (param === 'proposals' || param === 'design-agreement' || param === 'design-steps') {
    return { ...defaultViews, tab: 'quotes', quoteView: param }
  }
  return { ...defaultViews, tab: caseTabs.find((t) => t.key === param)?.key ?? 'quotes' }
}

export function caseTabParam(tab: CaseTabKey): string {
  return tab === 'site' ? 'logs' : tab
}
