export const caseTabs = [
  { key: 'quotes', label: '報價' },
  { key: 'changes', label: '變更單' },
  { key: 'payments', label: '請款' },
  { key: 'site', label: '工地' },
  { key: 'punch', label: '驗收' },
] as const

export type CaseTabKey = (typeof caseTabs)[number]['key']

export const siteViews = [
  { key: 'logs', label: '施工日誌' },
  { key: 'schedule', label: '工班排程' },
  { key: 'selections', label: '選材' },
] as const

export type SiteView = (typeof siteViews)[number]['key']

export type CaseTabState = { tab: CaseTabKey; siteView: SiteView }

export function resolveCaseTab(param: string | null): CaseTabState {
  const view = siteViews.find((v) => v.key === param)
  if (view) {
    return { tab: 'site', siteView: view.key }
  }
  const tab = caseTabs.find((t) => t.key === param)?.key ?? 'quotes'
  return { tab, siteView: 'logs' }
}

export function caseTabParam(tab: CaseTabKey): string {
  return tab === 'site' ? 'logs' : tab
}
