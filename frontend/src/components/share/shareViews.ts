import type { ClientIntakeShare, CrewScheduleShare, CrewStatementShare, PortfolioShare, ShareView } from '../../api/types.ts'
import { lazyPage } from '../../lib/lazyPage.ts'

export type AnyShare = ShareView | CrewStatementShare | CrewScheduleShare | ClientIntakeShare | PortfolioShare

export const QuoteView = lazyPage(() => import('./QuoteView.tsx'))
export const ChangeOrderView = lazyPage(() => import('./ChangeOrderView.tsx'))
export const PaymentView = lazyPage(() => import('./PaymentView.tsx'))
export const ProgressView = lazyPage(() => import('./ProgressView.tsx'))
export const AcceptanceView = lazyPage(() => import('./AcceptanceView.tsx'))
export const HandoverView = lazyPage(() => import('./HandoverView.tsx'))
export const MeetingView = lazyPage(() => import('./MeetingView.tsx'))
export const ProposalView = lazyPage(() => import('./ProposalView.tsx'))
export const DesignAgreementView = lazyPage(() => import('./DesignAgreementView.tsx'))
export const ConstructionContractView = lazyPage(() => import('./ConstructionContractView.tsx'))
export const EstimateView = lazyPage(() => import('./EstimateView.tsx'))
export const NeedsView = lazyPage(() => import('./NeedsView.tsx'))
export const OutletsView = lazyPage(() => import('./OutletsView.tsx'))
export const LightsView = lazyPage(() => import('./LightsView.tsx'))
export const DoorsView = lazyPage(() => import('./DoorsView.tsx'))
export const AirconsView = lazyPage(() => import('./AirconsView.tsx'))
export const CabinetsView = lazyPage(() => import('./CabinetsView.tsx'))
export const DocumentView = lazyPage(() => import('./DocumentView.tsx'))
export const DrawingApprovalView = lazyPage(() => import('./DrawingApprovalView.tsx'))
export const CrewView = lazyPage(() => import('./CrewView.tsx'))
export const CrewPriceView = lazyPage(() => import('./CrewPriceView.tsx'))
export const CrewAskView = lazyPage(() => import('./CrewAskView.tsx'))
export const SiteWallView = lazyPage(() => import('./SiteWallView.tsx'))
export const PunchView = lazyPage(() => import('./PunchView.tsx'))
export const PeerView = lazyPage(() => import('./PeerView.tsx'))
export const SelectionsView = lazyPage(() => import('./SelectionsView.tsx'))
export const SettlementView = lazyPage(() => import('./SettlementView.tsx'))
export const CrewScheduleView = lazyPage(() => import('./CrewScheduleView.tsx'))
export const CrewStatementPage = lazyPage(() => import('./CrewStatementPage.tsx'))
export const ClientIntakeView = lazyPage(() => import('./ClientIntakeView.tsx'))
export const PortfolioView = lazyPage(() => import('./PortfolioView.tsx'))

const viewOfKind: Record<AnyShare['kind'], { preload: () => Promise<void> }> = {
  quote: QuoteView,
  change_order: ChangeOrderView,
  payment: PaymentView,
  progress: ProgressView,
  acceptance: AcceptanceView,
  handover: HandoverView,
  meeting: MeetingView,
  proposal: ProposalView,
  design_agreement: DesignAgreementView,
  construction_contract: ConstructionContractView,
  estimate: EstimateView,
  needs: NeedsView,
  outlets: OutletsView,
  cabinets: CabinetsView,
  lights: LightsView,
  doors: DoorsView,
  aircons: AirconsView,
  document: DocumentView,
  drawing_approval: DrawingApprovalView,
  crew: CrewView,
  crew_price: CrewPriceView,
  crew_ask: CrewAskView,
  site_wall: SiteWallView,
  punch: PunchView,
  peer: PeerView,
  selections: SelectionsView,
  settlement: SettlementView,
  crew_schedule: CrewScheduleView,
  crew_statement: CrewStatementPage,
  client_intake: ClientIntakeView,
  portfolio: PortfolioView,
}

export async function withViewLoaded<T extends AnyShare>(share: T): Promise<T> {
  await viewOfKind[share.kind].preload()
  return share
}
