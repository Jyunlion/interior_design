import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useParams } from 'react-router'
import { api, ApiError, errorMessage } from '../api/client.ts'
import type { ClientIntakeShare, CrewScheduleShare, CrewStatementShare, ShareView, Studio } from '../api/types.ts'
import ErrorText from '../components/ErrorText.tsx'
import BackToProgress from '../components/share/BackToProgress.tsx'
import AcceptanceView from '../components/share/AcceptanceView.tsx'
import ContentChangedNotice from '../components/share/ContentChangedNotice.tsx'
import HandoverView from '../components/share/HandoverView.tsx'
import DocumentView from '../components/share/DocumentView.tsx'
import DrawingApprovalView from '../components/share/DrawingApprovalView.tsx'
import ProposalView from '../components/share/ProposalView.tsx'
import DesignAgreementView from '../components/share/DesignAgreementView.tsx'
import EstimateView from '../components/share/EstimateView.tsx'
import NeedsView from '../components/share/NeedsView.tsx'
import CabinetsView from '../components/share/CabinetsView.tsx'
import PrintButton from '../components/share/PrintButton.tsx'
import OutletsView from '../components/share/OutletsView.tsx'
import MeetingView from '../components/share/MeetingView.tsx'
import CrewView from '../components/share/CrewView.tsx'
import CrewPriceView from '../components/share/CrewPriceView.tsx'
import CrewScheduleView from '../components/share/CrewScheduleView.tsx'
import ClientIntakeView from '../components/share/ClientIntakeView.tsx'
import CrewStatementView from '../components/share/CrewStatementView.tsx'
import CrewStatementReply from '../components/share/CrewStatementReply.tsx'
import ChangeOrderView from '../components/share/ChangeOrderView.tsx'
import PaymentView from '../components/share/PaymentView.tsx'
import ProgressView from '../components/share/ProgressView.tsx'
import StopNoticeBanners from '../components/share/StopNoticeBanners.tsx'
import QuoteView from '../components/share/QuoteView.tsx'
import ClosedLink from '../components/share/ClosedLink.tsx'
import SelectionsView from '../components/share/SelectionsView.tsx'
import SettlementView from '../components/share/SettlementView.tsx'
import PunchView from '../components/share/PunchView.tsx'
import PeerView from '../components/share/PeerView.tsx'
import LargeTextToggle from '../components/share/LargeTextToggle.tsx'
import ShareTopBar from '../components/share/ShareTopBar.tsx'
import { openAllFolds } from '../lib/openFold.ts'
import StudioFooter from '../components/StudioFooter.tsx'
import { ProgressVisitContext, useArrival, visitFromState } from '../lib/progressVisit.ts'
import { usePageTitle } from '../lib/pageTitle.ts'
import { planRange } from '../lib/plannedDates.ts'
import { SharedPageContext } from '../lib/sharedPage.ts'
import { noSignerMemory, SignerNameContext, signerMemory, signerScope } from '../lib/signerName.ts'

const kindLabels: Record<ShareView['kind'], string> = {
  quote: '報價單',
  change_order: '變更單',
  payment: '請款通知',
  progress: '施工進度與付款紀錄',
  acceptance: '驗收缺失與改善進度',
  selections: '選材確認單',
  document: '圖面與文件',
  meeting: '會議紀錄',
  crew: '進場通知',
  settlement: '完工結算單',
  punch: '驗收缺失改善',
  peer: '案件資料（同業唯讀）',
  drawing_approval: '圖面確認',
  handover: '交屋點交清單',
  proposal: '設計提案',
  design_agreement: '設計委託單',
  estimate: '裝修概算（不是報價）',
  needs: '需求清單',
  outlets: '開關插座表',
  cabinets: '櫃體表',
  crew_price: '請師傅報價',
}

function kindLabel(view: ShareView): string {
  if (view.kind === 'payment' && view.payment?.status === 'paid') {
    return '收款收據'
  }
  return view.progress?.designSteps ? '設計進度與付款紀錄' : kindLabels[view.kind]
}

function sharedTitle(view: ShareView): string {
  return [kindLabel(view), view.studio?.name].filter(Boolean).join('｜')
}

function printWithFoldsOpen() {
  openAllFolds()
  window.print()
}

type AnyShare = ShareView | CrewStatementShare | CrewScheduleShare | ClientIntakeShare

function SharedDocument({ token }: { token: string }) {
  const [view, setView] = useState<AnyShare | null>(null)
  const [changed, setChanged] = useState(0)
  const [error, setError] = useState('')
  const [closedBy, setClosedBy] = useState<Studio>()

  useEffect(() => {
    api
      .getShare(token)
      .then(setView)
      .catch((failure) => {
        setError(errorMessage(failure))
        setClosedBy(failure instanceof ApiError ? failure.studio : undefined)
      })
  }, [token])

  function update(next: AnyShare) {
    setView(next)
    setChanged(0)
  }

  const fingerprint = view && 'fingerprint' in view ? view.fingerprint : undefined
  const page = useMemo(
    () => ({
      fingerprint,
      changed,
      reload: async () => {
        setView(await api.getShare(token))
        setChanged((times) => times + 1)
      },
    }),
    [token, fingerprint, changed],
  )

  if (!view && closedBy) {
    return <ClosedLink message={error} studio={closedBy} />
  }

  if (!view) {
    return (
      <main className="page page--narrow">
        {error ? <ErrorText message={error} /> : <p className="muted">載入中…</p>}
      </main>
    )
  }

  return (
    <SharedPageContext.Provider value={page}>
      <SharedView token={token} view={view} setView={update} />
    </SharedPageContext.Provider>
  )
}

function SharedView({ token, view, setView }: { token: string; view: AnyShare; setView: (view: AnyShare) => void }) {
  const scope = view.kind !== 'crew' && view.kind !== 'punch' && view.kind !== 'crew_statement' && view.kind !== 'crew_schedule' && view.kind !== 'crew_price' && view.kind !== 'client_intake' ? signerScope(view.case) : ''
  const memory = useMemo(() => (scope ? signerMemory(scope) : noSignerMemory), [scope])
  const { state } = useLocation()
  const visit = useMemo(() => (view.kind === 'progress' ? { token, here: true, asking: false } : visitFromState(state)), [view.kind, token, state])
  const title = useRef<HTMLHeadingElement>(null)
  useArrival(title)
  usePageTitle('case' in view ? sharedTitle(view) : '')

  if (view.kind === 'client_intake') {
    return (
      <main className="page share-page">
        <header className="doc-header">
          <ShareTopBar logo={view.logo} studioName={view.studio?.name} />
          <p className="doc-header__kind">
            {view.studio?.name && `${view.studio.name}・`}
            裝修需求調查
          </p>
          <h1>{view.intake.label ? `${view.intake.label}您好` : '您好'}</h1>
        </header>
        <ClientIntakeView token={token} intake={view.intake} onUpdated={setView} />
        {view.studio && <StudioFooter studio={view.studio} />}
      </main>
    )
  }

  if (view.kind === 'crew_schedule') {
    return (
      <main className="page share-page share-page--crew">
        <header className="doc-header">
          <LargeTextToggle />
          <p className="doc-header__kind">
            {view.studio?.name && `${view.studio.name}・`}
            我的行程
          </p>
          <h1>{view.schedule.crewName}</h1>
        </header>
        <ContentChangedNotice />
        <StopNoticeBanners notices={view.stopNotices} />
        <CrewScheduleView token={token} schedule={view.schedule} onUpdated={setView} />
        {view.studio && <StudioFooter studio={view.studio} />}
      </main>
    )
  }

  if (view.kind === 'crew_price') {
    return (
      <main className="page share-page share-page--crew">
        <header className="doc-header">
          <LargeTextToggle />
          <p className="doc-header__kind">
            {view.studio?.name && `${view.studio.name}・`}
            {kindLabel(view)}
          </p>
          <h1>{view.crewPrice?.crewName}</h1>
        </header>
        <ContentChangedNotice />
        {view.crewPrice && <CrewPriceView token={token} sheet={view.crewPrice} onUpdated={setView} />}
        {view.studio && <StudioFooter studio={view.studio} />}
      </main>
    )
  }

  if (view.kind === 'crew_statement') {
    return (
      <main className="page share-page share-page--crew">
        <header className="doc-header">
          <LargeTextToggle />
          <p className="doc-header__kind">
            {view.studio?.name && `${view.studio.name}・`}
            師傅對帳單
          </p>
          <h1>{view.statement.crewName}</h1>
        </header>
        <ContentChangedNotice />
        <CrewStatementView statement={view.statement}>
          <CrewStatementReply token={token} view={view} onUpdated={setView} />
        </CrewStatementView>
        {view.studio && <StudioFooter studio={view.studio} />}
        <PrintButton onPrint={printWithFoldsOpen}>列印／存成 PDF</PrintButton>
      </main>
    )
  }

  const period = planRange(view.case.startOn, view.case.finishOn, view.case.acceptedAt ?? view.progress?.acceptedAt)
  return (
    <ProgressVisitContext.Provider value={visit}>
      <SignerNameContext.Provider value={memory}>
        <main className={`page share-page${view.kind === 'crew' || view.kind === 'punch' ? ' share-page--crew' : ''}`}>
          <header className="doc-header">
            <ShareTopBar logo={view.logo} studioName={view.studio?.name} />
            <p className="doc-header__kind">
              {view.studio?.name && `${view.studio.name}・`}
              {kindLabel(view)}
            </p>
            <h1 ref={title} tabIndex={-1}>
              {view.case.name}
            </h1>
            {view.case.address && !view.case.name.includes(view.case.address) && <p className="muted doc-header__address">{view.case.address}</p>}
            {(view.kind === 'quote' || view.kind === 'progress') && period && <p className="muted">{period}</p>}
          </header>
          {visit.token && !visit.here && <BackToProgress token={visit.token} className="back-to-progress" label="‹ 回進度頁" />}
          <ContentChangedNotice />
          <StopNoticeBanners notices={view.stopNotices} caseName={view.case.name} />
          {view.kind === 'quote' && view.quote && <QuoteView token={token} quote={view.quote} installments={view.installments} startOn={view.case.startOn} designFee={view.separateDesignFee} questions={view.questions} priorEstimate={view.priorEstimate} onUpdated={setView} />}
          {view.kind === 'change_order' && view.changeOrder && (
            <ChangeOrderView token={token} order={view.changeOrder} contract={view.contract} finishOn={view.case.finishOn} calendar={view.case.workCalendar} onUpdated={setView} />
          )}
          {view.kind === 'payment' && view.payment && <PaymentView token={token} payment={view.payment} caseInfo={view.case} studio={view.studio} installments={view.installments} otherDue={view.otherDue} invoice={{ enabled: view.invoiceInfoEnabled ?? false, info: view.invoiceInfo }} onUpdated={setView} />}
          {view.kind === 'progress' && view.progress && <ProgressView token={token} progress={view.progress} studio={view.studio} finishOn={view.case.finishOn} calendar={view.case.workCalendar} onUpdated={setView} />}
          {view.kind === 'acceptance' && view.acceptance && (
            <AcceptanceView token={token} acceptance={view.acceptance} progressToken={view.progressToken} onUpdated={setView} />
          )}
          {view.kind === 'handover' && view.handover && <HandoverView token={token} handover={view.handover} progressToken={view.progressToken} onUpdated={setView} />}
          {view.kind === 'meeting' && view.meeting && <MeetingView token={token} meeting={view.meeting} onUpdated={setView} />}
          {view.kind === 'proposal' && view.proposal && <ProposalView key={token} token={token} proposal={view.proposal} onUpdated={setView} />}
          {view.kind === 'design_agreement' && view.designAgreement && <DesignAgreementView token={token} agreement={view.designAgreement} questions={view.questions} onUpdated={setView} />}
          {view.kind === 'estimate' && view.estimate && <EstimateView estimate={view.estimate} />}
          {view.kind === 'needs' && view.needs && <NeedsView token={token} needs={view.needs} onUpdated={setView} />}
          {view.kind === 'outlets' && view.outlets && <OutletsView token={token} outlets={view.outlets} onUpdated={setView} />}
          {view.kind === 'cabinets' && view.cabinets && <CabinetsView token={token} cabinets={view.cabinets} onUpdated={setView} />}
          {view.kind === 'document' && view.document && <DocumentView token={token} document={view.document} />}
          {view.kind === 'drawing_approval' && view.drawingApproval && <DrawingApprovalView token={token} approval={view.drawingApproval} onUpdated={setView} />}
          {view.kind === 'crew' && view.crew && <CrewView token={token} crew={view.crew} address={view.case.address} onUpdated={setView} />}
          {view.kind === 'punch' && view.punch && <PunchView token={token} punch={view.punch} address={view.case.address} onUpdated={setView} />}
          {view.kind === 'peer' && view.peer && <PeerView token={token} peer={view.peer} />}
          {view.kind === 'selections' && <SelectionsView token={token} selections={view.selections ?? []} taxRate={view.selectionTaxRate} onUpdated={setView} />}
          {view.kind === 'settlement' && view.settlement && (
            <SettlementView token={token} record={view.settlement} studio={view.studio} transfer={view.settlementTransfer} onUpdated={setView} />
          )}
          {view.studio && <StudioFooter studio={view.studio} />}
          <PrintButton onPrint={printWithFoldsOpen}>列印／存成 PDF</PrintButton>
        </main>
      </SignerNameContext.Provider>
    </ProgressVisitContext.Provider>
  )
}

function SharePage() {
  const token = useParams().token ?? ''
  return <SharedDocument key={token} token={token} />
}

export default SharePage
