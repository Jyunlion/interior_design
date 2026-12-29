export const caseTabs = [
  { key: 'design', label: '設計' },
  { key: 'quotes', label: '報價變更' },
  { key: 'payments', label: '帳務' },
  { key: 'site', label: '工地' },
  { key: 'punch', label: '驗收' },
] as const

export type CaseTabKey = (typeof caseTabs)[number]['key']

export const designViews = [
  { key: 'meetings', label: '見面與會議紀錄' },
  { key: 'design-agreement', label: '設計委託' },
  { key: 'design-steps', label: '設計時程' },
  { key: 'proposals', label: '設計提案' },
  { key: 'documents', label: '圖面' },
  { key: 'selections', label: '選材' },
] as const

export type DesignView = (typeof designViews)[number]['key'] | 'design'

export const quoteViews = [
  { key: 'quotes', label: '報價單' },
  { key: 'changes', label: '變更單' },
] as const

export type QuoteView = (typeof quoteViews)[number]['key']

export const moneyViews = [
  { key: 'payments', label: '業主請款' },
  { key: 'expenses', label: '支出' },
  { key: 'deposits', label: '押金' },
] as const

export type MoneyView = (typeof moneyViews)[number]['key']

export const siteViews = [
  { key: 'logs', label: '施工日誌' },
  { key: 'schedule', label: '工班排程' },
] as const

export type SiteView = (typeof siteViews)[number]['key']

export const visitsTab = 'visits'

export type CaseTabTarget = typeof visitsTab | CaseTabKey | DesignView | QuoteView | MoneyView | SiteView

export type CaseTabState = { tab: CaseTabKey; designView: DesignView; quoteView: QuoteView; moneyView: MoneyView; siteView: SiteView }

export type LandingTab = 'design' | 'quotes'

const defaultViews = { designView: 'design', quoteView: 'quotes', moneyView: 'payments', siteView: 'logs' } as const

function viewOf<Key extends string>(views: readonly { key: Key }[], param: string | null): Key | undefined {
  return views.find(({ key }) => key === param)?.key
}

export function resolveCaseTab(asked: string | null, landing: LandingTab = 'quotes'): CaseTabState {
  const param = asked === visitsTab ? (landing === 'design' ? 'meetings' : 'schedule') : asked
  const designView = viewOf(designViews, param)
  if (designView) {
    return { ...defaultViews, tab: 'design', designView }
  }
  const quoteView = viewOf(quoteViews, param)
  if (quoteView) {
    return { ...defaultViews, tab: 'quotes', quoteView }
  }
  const moneyView = viewOf(moneyViews, param)
  if (moneyView) {
    return { ...defaultViews, tab: 'payments', moneyView }
  }
  const siteView = viewOf(siteViews, param)
  if (siteView) {
    return { ...defaultViews, tab: 'site', siteView }
  }
  return { ...defaultViews, tab: viewOf(caseTabs, param) ?? landing }
}

export function caseTabParam(tab: CaseTabKey, quoteSigned = false): CaseTabTarget {
  if (tab === 'site') {
    return 'logs'
  }
  return tab === 'quotes' && quoteSigned ? 'changes' : tab
}
