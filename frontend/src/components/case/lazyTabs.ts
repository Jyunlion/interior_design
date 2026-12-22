import type { CaseTabState } from '../../lib/caseTabs.ts'
import { lazyPage } from '../../lib/lazyPage.ts'

export const ExpensesTab = lazyPage(() => import('./ExpensesTab.tsx'))
export const DepositsTab = lazyPage(() => import('./DepositsTab.tsx'))
export const ScheduleTab = lazyPage(() => import('./ScheduleTab.tsx'))
export const SelectionsPanel = lazyPage(() => import('./SelectionsPanel.tsx'))
export const DocumentsTab = lazyPage(() => import('./DocumentsTab.tsx'))
export const PunchPanel = lazyPage(() => import('./PunchPanel.tsx'))

const moneyTabs = { payments: null, expenses: ExpensesTab, deposits: DepositsTab }
const siteTabs = { logs: null, schedule: ScheduleTab, selections: SelectionsPanel, documents: DocumentsTab }

export const lazyCaseTabs = [ScheduleTab, ExpensesTab, PunchPanel, SelectionsPanel, DocumentsTab, DepositsTab]

export function preloadCaseTab({ tab, moneyView, siteView }: CaseTabState): void {
  if (tab === 'payments') {
    void moneyTabs[moneyView]?.preload()
  } else if (tab === 'site') {
    void siteTabs[siteView]?.preload()
  } else if (tab === 'punch') {
    void PunchPanel.preload()
  }
}
