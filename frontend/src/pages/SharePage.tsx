import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useParams } from 'react-router'
import type { ShareView, Studio } from '../api/types.ts'
import ErrorText from '../components/ErrorText.tsx'
import LoadRetryNotice from '../components/LoadRetryNotice.tsx'
import BackToProgress from '../components/share/BackToProgress.tsx'
import BusyPhotos from '../components/share/BusyPhotos.tsx'
import ContentChangedNotice from '../components/share/ContentChangedNotice.tsx'
import PrintButton from '../components/share/PrintButton.tsx'
import StopNoticeBanners from '../components/share/StopNoticeBanners.tsx'
import ClosedLink from '../components/share/ClosedLink.tsx'
import LargeTextToggle from '../components/share/LargeTextToggle.tsx'
import {
  AcceptanceView,
  CabinetsView,
  ChangeOrderView,
  ClientIntakeView,
  CrewAskView,
  CrewPriceView,
  CrewScheduleView,
  CrewStatementPage,
  CrewView,
  ConstructionContractView,
  DesignAgreementView,
  DocumentView,
  DrawingApprovalView,
  EstimateView,
  HandoverView,
  MeetingView,
  NeedsView,
  DoorsView,
  AirconsView,
  LightsView,
  OutletsView,
  PaymentView,
  PeerView,
  PortfolioView,
  ProgressView,
  ProposalView,
  PunchView,
  QuoteView,
  SelectionsView,
  SettlementView,
  SiteWallView,
  withViewLoaded,
  type AnyShare,
} from '../components/share/shareViews.ts'
import ShareTopBar from '../components/share/ShareTopBar.tsx'
import { DimensionsContext, dimensionsOf } from '../lib/dimensionContext.ts'
import { openAllFolds } from '../lib/openFold.ts'
import StudioFooter from '../components/StudioFooter.tsx'
import { ProgressVisitContext, useArrival, visitFromState } from '../lib/progressVisit.ts'
import { usePageTitle } from '../lib/pageTitle.ts'
import { defectsPlace } from '../lib/share.ts'
import { printWithPhotos } from '../lib/printWithPhotos.ts'
import { planRange } from '../lib/plannedDates.ts'
import { SharedPageContext, takesNoAnswer } from '../lib/sharedPage.ts'
import { noSignerMemory, SignerNameContext, signerMemory, signerScope } from '../lib/signerName.ts'
import { useStudioLook } from '../lib/useStudioLook.ts'
import { useLatestRequest } from '../lib/useLatestRequest.ts'
import { usePrintFooter } from '../lib/usePrintFooter.ts'
import '../styles/next-step.css'
import '../styles/print-document.css'
import '../styles/sample-page.css'
import { shareApi } from '../api/share.ts'
import { ApiError, errorMessage, isRetryableError } from '../api/request.ts'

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
  construction_contract: '工程合約書',
  estimate: '裝修概算（不是報價）',
  needs: '需求清單',
  outlets: '開關插座表',
  cabinets: '櫃體表',
  lights: '燈具表',
  doors: '室內門表',
  aircons: '冷氣配置表',
  crew_price: '請師傅報價',
  crew_ask: '這幾天能不能來',
  site_wall: '工地施工單',
}

function kindLabel(view: ShareView, defectsFirst = false): string {
  if (defectsFirst) {
    return kindLabels.punch
  }
  if (view.kind === 'payment' && view.payment?.status === 'paid') {
    return '收款收據'
  }
  if (view.progress?.acceptedAt) {
    return '完工與保固'
  }
  return view.progress?.designSteps ? '設計進度與付款紀錄' : kindLabels[view.kind]
}

function sharedTitle(view: ShareView, defectsFirst: boolean): string {
  return [kindLabel(view, defectsFirst), view.studio?.name].filter(Boolean).join('｜')
}

function printedName(view: AnyShare): string {
  if (view.kind === 'quote' && view.quote) {
    return `報價單 第 ${view.quote.version} 版`
  }
  if (view.kind === 'change_order' && view.changeOrder) {
    return `變更單 #${view.changeOrder.number}`
  }
  return view.kind === 'design_agreement' && view.designAgreement ? `設計委託單 第 ${view.designAgreement.version} 版` : ''
}

function printedFooter(view: AnyShare): string {
  const name = printedName(view)
  return name && [view.studio?.name, 'case' in view && view.case.name, name].filter(Boolean).join('　')
}

function printWithFoldsOpen() {
  openAllFolds()
  void printWithPhotos()
}

function SharedDocument({ token }: { token: string }) {
  const [view, setView] = useState<AnyShare | null>(null)
  const [changed, setChanged] = useState(0)
  const [error, setError] = useState('')
  const [closedBy, setClosedBy] = useState<Studio>()
  const [retryable, setRetryable] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const startRequest = useLatestRequest()

  useEffect(() => {
    const isLatest = startRequest()
    shareApi
      .getShare(token)
      .then(withViewLoaded)
      .then((found) => isLatest() && setView(found))
      .catch((failure) => {
        if (!isLatest()) {
          return
        }
        setError(errorMessage(failure))
        setRetryable(isRetryableError(failure))
        setClosedBy(failure instanceof ApiError ? failure.studio : undefined)
      })
  }, [token, attempt, startRequest])

  function retry() {
    setError('')
    setAttempt((times) => times + 1)
  }

  function update(next: AnyShare) {
    startRequest()
    setView(next)
    setChanged(0)
  }

  const fingerprint = view && 'fingerprint' in view ? view.fingerprint : undefined
  const measured = view && 'photoDimensions' in view ? view.photoDimensions : undefined
  const dimensions = useMemo(() => dimensionsOf(measured), [measured])
  const page = useMemo(() => {
    const refresh = async () => {
      const isLatest = startRequest()
      const found = await shareApi.getShare(token)
      if (isLatest()) {
        setView(found)
      }
      return isLatest()
    }
    return {
      fingerprint,
      changed,
      refresh,
      reload: async () => {
        if (await refresh()) {
          setChanged((times) => times + 1)
        }
      },
    }
  }, [token, fingerprint, changed, startRequest])

  if (!view && closedBy) {
    return <ClosedLink message={error} studio={closedBy} />
  }

  if (!view) {
    return (
      <main className="page page--narrow">
        {error ? retryable ? <LoadRetryNotice text={error} onRetry={retry} /> : <ErrorText message={error} /> : <p className="muted">載入中…</p>}
      </main>
    )
  }

  return (
    <SharedPageContext.Provider value={page}>
      {'case' in view && view.case.sample && <p className="sample-page">範例，內容都是虛構的</p>}
      <DimensionsContext.Provider value={dimensions}>
        <SharedView token={token} view={view} setView={update} />
      </DimensionsContext.Provider>
    </SharedPageContext.Provider>
  )
}

function SharedView({ token, view, setView }: { token: string; view: AnyShare; setView: (view: AnyShare) => void }) {
  const scope = view.kind !== 'crew' && view.kind !== 'punch' && view.kind !== 'crew_statement' && view.kind !== 'crew_schedule' && view.kind !== 'crew_price' && view.kind !== 'crew_ask' && view.kind !== 'site_wall' && view.kind !== 'client_intake' && view.kind !== 'portfolio' ? signerScope(view.case) : ''
  const memory = useMemo(() => (scope ? signerMemory(scope) : noSignerMemory), [scope])
  const { state, hash } = useLocation()
  const defectsFirst = view.kind === 'crew' && hash === `#${defectsPlace}` && Boolean(view.crew?.punchItems?.length)
  const visit = useMemo(() => (view.kind === 'progress' ? { token, here: true, asking: false } : visitFromState(state)), [view.kind, token, state])
  const title = useRef<HTMLHeadingElement>(null)
  useStudioLook('color' in view ? view.color : undefined)
  useArrival(title)
  usePageTitle('case' in view ? sharedTitle(view, defectsFirst) : '')
  usePrintFooter(printedFooter(view), view.kind === 'quote')

  if (view.kind === 'portfolio') {
    return <PortfolioView token={token} view={view} />
  }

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

  if (view.kind === 'crew_price' || view.kind === 'crew_ask') {
    return (
      <main className="page share-page share-page--crew">
        <header className="doc-header">
          <LargeTextToggle />
          <p className="doc-header__kind">
            {view.studio?.name && `${view.studio.name}・`}
            {kindLabel(view)}
          </p>
          <h1>{(view.crewPrice ?? view.crewAsk)?.crewName}</h1>
        </header>
        <ContentChangedNotice />
        {view.crewPrice && <CrewPriceView token={token} sheet={view.crewPrice} onUpdated={setView} />}
        {view.crewAsk && <CrewAskView token={token} sheet={view.crewAsk} onUpdated={setView} />}
        {view.studio && <StudioFooter studio={view.studio} />}
      </main>
    )
  }

  if (view.kind === 'site_wall') {
    return (
      <main className="page share-page share-page--crew">
        <header className="doc-header">
          <LargeTextToggle />
          {view.studio?.name && <p className="doc-header__kind">{view.studio.name}</p>}
          <h1>{kindLabel(view)}</h1>
        </header>
        {view.siteWall && <SiteWallView wall={view.siteWall} />}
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
        <CrewStatementPage token={token} view={view} onUpdated={setView} />
        {view.studio && <StudioFooter studio={view.studio} />}
        <PrintButton onPrint={printWithFoldsOpen}>列印／存成 PDF</PrintButton>
      </main>
    )
  }

  const notices = (
    <>
      {visit.token && !visit.here && <BackToProgress token={visit.token} className="back-to-progress" label="‹ 回進度頁" />}
      <ContentChangedNotice closed={takesNoAnswer(view)} />
      <StopNoticeBanners notices={view.stopNotices} caseName={view.case.name} />
    </>
  )
  const period = planRange(view.case.startOn, view.case.finishOn, view.case.acceptedAt ?? view.progress?.acceptedAt)
  return (
    <ProgressVisitContext.Provider value={visit}>
      <SignerNameContext.Provider value={memory}>
        <main className={`page share-page${view.kind === 'crew' || view.kind === 'punch' ? ' share-page--crew' : ''}`}>
          {view.kind === 'proposal' && view.proposal ? (
            <ProposalView key={token} token={token} proposal={view.proposal} family={view.family} masthead={{ caseName: view.case.name, address: view.case.address, studioName: view.studio?.name, logo: view.logo, titleRef: title }} onUpdated={setView}>
              {notices}
            </ProposalView>
          ) : view.kind === 'progress' && view.progress ? (
            <ProgressView
              token={token}
              progress={view.progress}
              studio={view.studio}
              finishOn={view.case.finishOn}
              calendar={view.case.workCalendar}
              clientName={view.case.clientName}
              masthead={{ caseName: view.case.name, title: view.progress.title, words: view.progress.words, address: view.case.address, period, studioName: view.studio?.name, logo: view.logo, titleRef: title }}
              onUpdated={setView}
            >
              {notices}
            </ProgressView>
          ) : view.kind === 'quote' && view.quote ? (
            <QuoteView
              token={token}
              quote={view.quote}
              book={view.quoteBook}
              masthead={{ caseName: view.case.name, address: view.case.address, period, studioName: view.studio?.name, logo: view.logo, titleRef: title }}
              installments={view.installments}
              startOn={view.case.startOn}
              designFee={view.separateDesignFee}
              questions={view.questions}
              revision={view.quoteRevision}
              priorEstimate={view.priorEstimate}
              onUpdated={setView}
            >
              {notices}
            </QuoteView>
          ) : (
            <>
              <header className="doc-header">
                <ShareTopBar logo={view.logo} studioName={view.studio?.name} />
                <p className="doc-header__kind">
                  {view.studio?.name && `${view.studio.name}・`}
                  {kindLabel(view, defectsFirst)}
                </p>
                <h1 ref={title} tabIndex={-1}>
                  {view.case.name}
                </h1>
                {view.case.address && !view.case.name.includes(view.case.address) && <p className="muted doc-header__address">{view.case.address}</p>}
              </header>
              {notices}
            </>
          )}
          {view.kind === 'change_order' && view.changeOrder && (
            <ChangeOrderView token={token} order={view.changeOrder} contract={view.contract} finishOn={view.case.finishOn} calendar={view.case.workCalendar} onUpdated={setView} />
          )}
          {view.kind === 'payment' && view.payment && <PaymentView token={token} payment={view.payment} caseInfo={view.case} studio={view.studio} installments={view.installments} otherDue={view.otherDue} invoice={{ enabled: view.invoiceInfoEnabled ?? false, info: view.invoiceInfo }} onUpdated={setView} />}
          {view.kind === 'acceptance' && view.acceptance && (
            <AcceptanceView token={token} acceptance={view.acceptance} progressToken={view.progressToken} onUpdated={setView} />
          )}
          {view.kind === 'handover' && view.handover && <HandoverView token={token} handover={view.handover} heldRetention={view.heldRetention} progressToken={view.progressToken} onUpdated={setView} />}
          {view.kind === 'meeting' && view.meeting && <MeetingView token={token} meeting={view.meeting} questions={view.questions} onUpdated={setView} />}
          {view.kind === 'design_agreement' && view.designAgreement && <DesignAgreementView token={token} agreement={view.designAgreement} questions={view.questions} onUpdated={setView} />}
          {view.kind === 'construction_contract' && view.constructionContract && <ConstructionContractView token={token} contract={view.constructionContract} questions={view.questions} onUpdated={setView} />}
          {view.kind === 'estimate' && view.estimate && <EstimateView estimate={view.estimate} />}
          {view.kind === 'needs' && view.needs && <NeedsView token={token} needs={view.needs} questions={view.questions} onUpdated={setView} />}
          {view.kind === 'lights' && view.lights && <LightsView token={token} lights={view.lights} questions={view.questions} onUpdated={setView} />}
          {view.kind === 'doors' && view.doors && <DoorsView token={token} doors={view.doors} questions={view.questions} onUpdated={setView} />}
          {view.kind === 'aircons' && view.aircons && <AirconsView token={token} aircons={view.aircons} questions={view.questions} onUpdated={setView} />}
          {view.kind === 'outlets' && view.outlets && <OutletsView token={token} outlets={view.outlets} questions={view.questions} onUpdated={setView} />}
          {view.kind === 'cabinets' && view.cabinets && <CabinetsView token={token} cabinets={view.cabinets} questions={view.questions} onUpdated={setView} />}
          {view.kind === 'document' && view.document && <DocumentView token={token} document={view.document} />}
          {view.kind === 'drawing_approval' && view.drawingApproval && <DrawingApprovalView token={token} approval={view.drawingApproval} questions={view.questions} onUpdated={setView} />}
          {view.kind === 'crew' && view.crew && <CrewView token={token} crew={view.crew} address={view.case.address} defectsFirst={defectsFirst} onUpdated={setView} />}
          {view.kind === 'punch' && view.punch && <PunchView token={token} punch={view.punch} address={view.case.address} onUpdated={setView} />}
          {view.kind === 'peer' && view.peer && <PeerView token={token} peer={view.peer} />}
          {view.kind === 'selections' && <SelectionsView token={token} selections={view.selections ?? []} taxRate={view.selectionTaxRate} signed={view.quoteSigned} family={view.family} questions={view.questions} onUpdated={setView} />}
          {view.kind === 'settlement' && view.settlement && (
            <SettlementView token={token} record={view.settlement} studio={view.studio} transfer={view.settlementTransfer} questions={view.questions} onUpdated={setView} />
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
  return (
    <>
      <SharedDocument key={token} token={token} />
      <BusyPhotos />
    </>
  )
}

export default SharePage
