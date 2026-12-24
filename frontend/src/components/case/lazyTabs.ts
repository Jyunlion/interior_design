import type { CaseTabState } from '../../lib/caseTabs.ts'
import { lazyPage } from '../../lib/lazyPage.ts'

export const PaymentsTab = lazyPage(() => import('./PaymentsTab.tsx'))
export const ExpensesTab = lazyPage(() => import('./ExpensesTab.tsx'))
export const DepositsTab = lazyPage(() => import('./DepositsTab.tsx'))
export const ScheduleTab = lazyPage(() => import('./ScheduleTab.tsx'))
export const SelectionsPanel = lazyPage(() => import('./SelectionsPanel.tsx'))
export const DocumentsTab = lazyPage(() => import('./DocumentsTab.tsx'))
export const DesignScheduleTab = lazyPage(() => import('./DesignScheduleTab.tsx'))
export const MeetingsTab = lazyPage(() => import('./MeetingsTab.tsx'))
export const PunchPanel = lazyPage(() => import('./PunchPanel.tsx'))

const moneyTabs = { payments: PaymentsTab, expenses: ExpensesTab, deposits: DepositsTab }
const siteTabs = { logs: null, schedule: ScheduleTab, selections: SelectionsPanel, documents: DocumentsTab }

export const DesignStageBlock = lazyPage(() => import('./DesignStageBlock.tsx'))

export const lazyCaseTabs = [PaymentsTab, ScheduleTab, ExpensesTab, PunchPanel, SelectionsPanel, DocumentsTab, DepositsTab, DesignScheduleTab, MeetingsTab]

export function preloadCaseTab({ tab, moneyView, siteView, changeView, quoteView }: CaseTabState): void {
  if (tab === 'payments') {
    void moneyTabs[moneyView].preload()
  } else if (tab === 'site') {
    void siteTabs[siteView]?.preload()
  } else if (tab === 'punch') {
    void PunchPanel.preload()
  } else if (tab === 'changes' && changeView === 'meetings') {
    void MeetingsTab.preload()
  } else if (quoteView === 'design-steps') {
    void DesignScheduleTab.preload()
  }
}
