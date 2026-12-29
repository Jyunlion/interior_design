import { resolveCaseTab } from '../../lib/caseTabs.ts'
import { lazyPage } from '../../lib/lazyPage.ts'

export const ChangeOrdersTab = lazyPage(() => import('./ChangeOrdersTab.tsx'))
export const LaterItemsCard = lazyPage(() => import('./LaterItemsCard.tsx'))
export const RequestItem = lazyPage(() => import('./RequestItem.tsx'))
export const PaymentsTab = lazyPage(() => import('./PaymentsTab.tsx'))
export const ExpensesTab = lazyPage(() => import('./ExpensesTab.tsx'))
export const DepositsTab = lazyPage(() => import('./DepositsTab.tsx'))
export const ScheduleTab = lazyPage(() => import('./ScheduleTab.tsx'))
export const SelectionsPanel = lazyPage(() => import('./SelectionsPanel.tsx'))
export const DocumentsTab = lazyPage(() => import('./DocumentsTab.tsx'))
export const DesignScheduleTab = lazyPage(() => import('./DesignScheduleTab.tsx'))
export const PunchPanel = lazyPage(() => import('./PunchPanel.tsx'))

export const MeetingsTab = lazyPage(() => import('./MeetingsTab.tsx'))
export const DesignAgreementsTab = lazyPage(() => import('./DesignAgreementsTab.tsx'))
export const ProposalsTab = lazyPage(() => import('./ProposalsTab.tsx'))
export const DesignOverview = lazyPage(() => import('./DesignOverview.tsx'))
export const CoverSheet = lazyPage(() => import('./CoverSheet.tsx'))
export const TodoTemplateSheet = lazyPage(() => import('./TodoTemplateSheet.tsx'))
export const SpotStrip = lazyPage(() => import('../spots/SpotStrip.tsx'))
export const SiteLogsTab = lazyPage(() => import('./SiteLogsTab.tsx'))
export const SiteTools = lazyPage(() => import('./SiteTools.tsx'))
export const SampleCaseStrip = lazyPage(() => import('./SampleCaseStrip.tsx'))
export const DesignStageBlock = lazyPage(() => import('./DesignStageBlock.tsx'))

const designTabs = { design: DesignOverview, meetings: MeetingsTab, 'design-agreement': DesignAgreementsTab, 'design-steps': DesignScheduleTab, proposals: ProposalsTab, documents: DocumentsTab, selections: SelectionsPanel }
const moneyTabs = { payments: PaymentsTab, expenses: ExpensesTab, deposits: DepositsTab }
const siteTabs = { logs: SiteLogsTab, schedule: ScheduleTab }

export const lazyCaseTabs = [DesignOverview, ChangeOrdersTab, PaymentsTab, ScheduleTab, ExpensesTab, PunchPanel, SelectionsPanel, DocumentsTab, DepositsTab, DesignScheduleTab, MeetingsTab, DesignAgreementsTab, ProposalsTab, SiteLogsTab, SpotStrip]

export function preloadCaseTab(param: string | null): void {
  const { tab, designView, moneyView, quoteView, siteView } = resolveCaseTab(param)
  if (tab === 'design' || param === null) {
    void designTabs[designView].preload()
  } else if (tab === 'quotes' && quoteView === 'changes') {
    void ChangeOrdersTab.preload()
  } else if (tab === 'payments') {
    void moneyTabs[moneyView].preload()
  } else if (tab === 'site') {
    void siteTabs[siteView].preload()
    void SiteTools.preload()
  } else if (tab === 'punch') {
    void PunchPanel.preload()
  }
}
