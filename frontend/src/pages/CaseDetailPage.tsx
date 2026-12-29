import { Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useNavigationType, useParams, useSearchParams } from 'react-router'
import type { Case, Warranty } from '../api/types.ts'
import QuotesTab from '../components/case/QuotesTab.tsx'
import { ChangeOrdersTab, DepositsTab, DesignAgreementsTab, DesignOverview, DesignScheduleTab, DesignStageBlock, DocumentsTab, ExpensesTab, MeetingsTab, PaymentsTab, preloadCaseTab, ProposalsTab, PunchPanel, SampleCaseStrip, ScheduleTab, SelectionsPanel, SiteLogsTab } from '../components/case/lazyTabs.ts'
import ErrorText from '../components/ErrorText.tsx'
import PageHeader from '../components/PageHeader.tsx'
import CaseBar from '../components/case/CaseBar.tsx'
import CaseHead from '../components/case/CaseHead.tsx'
import CaseProgressLink from '../components/case/CaseProgressLink.tsx'
import CaseStatus from '../components/case/CaseStatus.tsx'
import CaseCrewRequests from '../components/case/CaseCrewRequests.tsx'
import CaseCrewClaims from '../components/case/CaseCrewClaims.tsx'
import CaseAlerts from '../components/case/CaseAlerts.tsx'
import CaseTodos from '../components/case/CaseTodos.tsx'
import DesignViewHead from '../components/case/DesignViewHead.tsx'
import SettlementPrompt from '../components/case/SettlementPrompt.tsx'
import SiteShortcuts from '../components/case/SiteShortcuts.tsx'
import ViewBar from '../components/case/ViewBar.tsx'
import NeverConfirmed from '../components/case/NeverConfirmed.tsx'
import WaitingOnClient from '../components/case/WaitingOnClient.tsx'
import { WarrantyCheckin } from '../components/case/lazyWarranty.ts'
import { agendaRecordPath, openedFromAgenda } from '../lib/agendaPath.ts'
import { landingTab, waitingClientAnchor, type CaseView } from '../lib/attention.ts'
import { crewRequestsAnchor } from '../lib/crewRequests.ts'
import type { CaseSection } from '../lib/caseAlerts.ts'
import { urgentKinds } from '../lib/caseUrgency.ts'
import { useCaseAlerts } from '../lib/useCaseAlerts.ts'
import { sectionInHash, useCaseSection } from '../lib/useCaseSection.ts'
import { caseHistoryPath } from '../lib/caseHistoryPath.ts'
import { caseTodosAnchor } from '../lib/todos.ts'
import { caseTabParam, caseTabs, moneyViews, quoteViews, resolveCaseTab, siteViews } from '../lib/caseTabs.ts'
import { caseDots } from '../lib/caseTabDots.ts'
import { visibleDesignStage } from '../lib/designStage.ts'
import { todayInTaipei } from '../lib/format.ts'
import { spaceBackPath } from '../lib/spacePaths.ts'
import { rememberCase } from '../lib/recents.ts'
import { revealTabs } from '../lib/reveal.ts'
import { expensePrefill } from '../lib/expensePrefill.ts'
import { prefetchCasePage, prefetchCaseTab } from '../lib/casePrefetch.ts'
import { slashDate } from '../lib/dateText.ts'
import { useProgressLink } from '../lib/useProgressLink.ts'
import { useFreshLoad } from '../lib/useFreshLoad.ts'
import QuickCaptureButton from '../components/quick/QuickCaptureButton.tsx'
import { useWhenRecorded } from '../lib/recorded.ts'
import { useWideScreen } from '../lib/useWideScreen.ts'
import '../styles/case-tabs.css'
import '../styles/case-desk.css'
import { casePageApi } from '../api/casePage.ts'
import { errorMessage } from '../api/request.ts'
import { crewClaimsAnchor, warrantyCheckinAnchor } from '../lib/casePlaces.ts'

const tabLoading = <p className="muted">載入中…</p>

const sectionNames: Record<CaseSection, string> = {
  'waiting-client': '等業主處理',
  'case-todos': '待辦',
  'crew-requests': '師傅要的東西',
  'crew-claims': '師傅請款',
  'warranty-checkin': '保固',
}

function ExpiringWarranty({ caseData, warranty, onSent }: { caseData: Case; warranty: Warranty; onSent: () => void }) {
  return (
    <div className="notice notice--warning stack">
      <p>
        保固 {slashDate(warranty.startsOn)} 起至 {slashDate(warranty.endsOn)}，剩 {warranty.daysLeft} 天。到期前邀業主檢查一次，有問題請他用進度連結拍照報修。
      </p>
      <Suspense>
        <WarrantyCheckin caseData={caseData} warranty={warranty} onSent={onSent} />
      </Suspense>
    </div>
  )
}

function CaseDetailPage() {
  const caseId = Number(useParams().caseId)
  const [searchParams, setSearchParams] = useSearchParams()
  const { hash, state } = useLocation()
  const navigate = useNavigate()
  const [caseData, setCaseData] = useState<Case | null>(null)
  const [error, setError] = useState('')
  const tabsAnchor = useRef<HTMLDivElement>(null)
  const [todosVersion, setTodosVersion] = useState(0)
  const askedTab = useRef<string | null>(null)
  const { alerts, report, hasContent } = useCaseAlerts(caseData)
  const { section, openSection, toggleInPlace, closeSection } = useCaseSection(alerts)
  const progressLink = useProgressLink(caseId)
  const [firstParam] = useState(() => searchParams.get('tab'))

  const shownTab = searchParams.get('tab') ?? ''
  const opened = (state as Partial<CaseView> | null)?.whole
  const wide = useWideScreen()
  const fromAgenda = openedFromAgenda(searchParams)
  const space = searchParams.get('space')
  const tabParams = (tab: string) => ({ tab, ...(fromAgenda && { via: 'agenda' }), ...(space && tab === shownTab && { space }) })
  const contentFirst = !wide && shownTab !== '' && !opened && !sectionInHash(hash)
  const wasContentFirst = useRef(contentFirst)
  const wasWide = useRef(wide)
  const wholeCase = useRef<HTMLDivElement>(null)
  const goingBack = useNavigationType() === 'POP'

  useLayoutEffect(() => {
    const rotated = wasWide.current !== wide
    wasWide.current = wide
    if (wasContentFirst.current === contentFirst) {
      return
    }
    wasContentFirst.current = contentFirst
    if (rotated) {
      if (contentFirst && wholeCase.current?.contains(document.activeElement)) {
        wasContentFirst.current = false
        setSearchParams((params) => params, { replace: true, state: { whole: 'head' } satisfies Partial<CaseView> })
      }
      return
    }
    if (!goingBack) {
      window.scrollTo(0, 0)
    }
    if (!contentFirst) {
      wholeCase.current?.focus({ preventScroll: true })
    }
  }, [contentFirst, goingBack, wide, setSearchParams])

  useEffect(() => {
    if (askedTab.current === shownTab) {
      askedTab.current = null
      revealTabs(tabsAnchor.current)
    }
  }, [shownTab])

  function showTab(param: string) {
    if (param === shownTab && contentFirst) {
      revealTabs(tabsAnchor.current)
      return
    }
    askedTab.current = param
    prefetchCaseTab(caseId, param)
    setSearchParams(tabParams(param), { replace: true })
  }

  function openDesignView(param: string) {
    askedTab.current = param
    prefetchCaseTab(caseId, param)
    setSearchParams(tabParams(param), { state: { overview: shownTab } })
  }

  function showWholeCase(whole: CaseView['whole']) {
    setSearchParams(tabParams(shownTab), { replace: true, state: { whole } })
  }

  function backToOverview() {
    const overview = (state as { overview?: string } | null)?.overview
    if (overview === undefined) {
      showTab('design')
      return
    }
    askedTab.current = overview
    void navigate(-1)
  }

  const { load: reload } = useFreshLoad(caseId, () => casePageApi.getCase(caseId), setCaseData, (failure) => setError(errorMessage(failure)))

  useWhenRecorded(caseId, reload)

  useEffect(() => {
    if (caseData) {
      rememberCase(caseData)
    }
  }, [caseData])
  useEffect(() => preloadCaseTab(firstParam), [firstParam])
  useEffect(() => prefetchCasePage(caseId, firstParam), [caseId, firstParam])

  if (!caseData) {
    return (
      <main className="page page--wide desk">
        <PageHeader title="案件" backTo="/" />
        <ErrorText message={error} />
      </main>
    )
  }

  const { summary } = caseData
  const { tab, designView, siteView, moneyView, quoteView } = resolveCaseTab(shownTab, landingTab(caseData))
  const designStage = visibleDesignStage(caseData)
  const shownAlerts = tab === 'payments' ? alerts.filter((alert) => alert.key !== 'transfers') : alerts
  const today = todayInTaipei()
  const urgent = urgentKinds(caseData, today)
  const dots = caseDots(alerts, urgent, today, landingTab(caseData))
  const spaceSheet = spaceBackPath(searchParams, caseId)
  const backTo = fromAgenda ? agendaRecordPath(caseId) : spaceSheet ? spaceSheet : caseData.archivedAt ? '/?archived=true' : '/'
  const todosAdded = () => setTodosVersion((version) => version + 1)
  return (
    <main className="page page--with-bar page--wide desk">
      {contentFirst ? (
        <CaseBar caseData={caseData} backTo={backTo} urgent={urgent.length} onOpen={() => showWholeCase(urgent.length > 0 ? 'alerts' : 'head')} />
      ) : (
        <PageHeader
          title={caseData.name}
          backTo={backTo}
          actions={
            <>
              <Link className="button button--quiet button--small" to={caseHistoryPath(caseId)} aria-label="確認紀錄">
                紀錄
              </Link>
              <Link className="button button--quiet button--small" to={`/cases/${caseId}/edit`}>
                編輯
              </Link>
            </>
          }
        />
      )}
      {contentFirst && <CaseProgressLink caseData={caseData} progressLink={progressLink} onChanged={setCaseData} />}
      {caseData.sample && (
        <Suspense>
          <SampleCaseStrip shownTab={shownTab} onShowTab={showTab} />
        </Suspense>
      )}
      <div ref={wholeCase} className="case-overview desk__side" hidden={contentFirst} tabIndex={-1}>
        {caseData.archivedAt && (
          <p className="notice notice--warning">
            此案件已封存，不會出現在案件列表。<Link to={`/cases/${caseId}/edit`}>到編輯頁還原或永久刪除</Link>
          </p>
        )}
        <CaseHead caseData={caseData} progressLink={progressLink} onChanged={setCaseData} />
        {!contentFirst && <CaseProgressLink caseData={caseData} progressLink={progressLink} onChanged={setCaseData} />}
        <div className="case-overview__side">
          {!contentFirst && <CaseAlerts alerts={shownAlerts} urgent={urgent} startUnfolded={opened === 'alerts'} openSection={section} onOpenSection={openSection} onCloseSection={closeSection} onShowTab={showTab} />}
          {!caseData.archivedAt && (
            <>
              <SettlementPrompt caseData={caseData} onAlerts={report} />
              <WaitingOnClient caseData={caseData} open={section === waitingClientAnchor} onChanged={reload} onAlerts={report} />
              <CaseCrewRequests caseId={caseData.id} open={section === crewRequestsAnchor} onChanged={reload} onAlerts={report} />
              <CaseCrewClaims caseId={caseData.id} open={section === crewClaimsAnchor} onChanged={reload} onAlerts={report} />
            </>
          )}
          {caseData.warranty?.status === 'expiring' && section === warrantyCheckinAnchor && (
            <ExpiringWarranty caseData={caseData} warranty={caseData.warranty} onSent={reload} />
          )}
          {section && section !== caseTodosAnchor && hasContent(section) && (
            <button type="button" className="button button--quiet button--small" onClick={closeSection}>
              收起{sectionNames[section]}
            </button>
          )}
        </div>
        <div className="case-overview__side">
          {designStage && (
            <Suspense fallback={<div className="design-stage-space" />}>
              <DesignStageBlock caseData={caseData} stage={designStage} onShowTab={showTab} onReturn={reload} />
            </Suspense>
          )}
          <NeverConfirmed caseId={caseData.id} todos={caseData.neverConfirmed} />
          <CaseStatus key={caseData.id} caseData={caseData} moneyShown={tab !== 'payments'} onShowChanges={() => showTab('changes')} />
          {!caseData.archivedAt && (
            <CaseTodos
              caseId={caseData.id}
              refresh={todosVersion}
              startOn={caseData.startOn}
              finishOn={caseData.finishOn}
              open={section === caseTodosAnchor}
              onOpenChange={(open) => toggleInPlace(caseTodosAnchor, open)}
              onChanged={reload}
              onAlerts={report}
            />
          )}
        </div>
      </div>
      <div className="desk__main">
        <div ref={tabsAnchor} className="tabs-anchor" />
        <nav className="tabs tabs--case" role="tablist">
          {caseTabs.map((t) => {
            const dot = dots.tab(t.key)
            return (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={tab === t.key}
                className={`tabs__tab${tab === t.key ? ' tabs__tab--active' : ''}`}
                onClick={() => showTab(tab === t.key && t.key !== 'design' && shownTab ? shownTab : caseTabParam(t.key, summary.confirmedQuoteTotal > 0))}
              >
                {t.label}
                {dot && <span className="tabs__dot" role="img" aria-label={dot} />}
              </button>
            )
          })}
        </nav>
        <div className="case-tab-panel" data-tab-content>
          <Suspense key={tab === 'design' ? designView : tab} fallback={tabLoading}>
            {tab === 'design' && (
              <>
                {designView !== 'design' && <DesignViewHead view={designView} back={space && spaceSheet ? { label: space, to: spaceSheet } : undefined} onBack={backToOverview} />}
                {designView === 'design' && <DesignOverview caseData={caseData} onShowTab={openDesignView} onChanged={setCaseData} />}
                {designView === 'meetings' && <MeetingsTab caseData={caseData} onChanged={reload} />}
                {designView === 'design-agreement' && <DesignAgreementsTab caseData={caseData} onChanged={reload} />}
                {designView === 'design-steps' && <DesignScheduleTab caseData={caseData} onChanged={reload} />}
                {designView === 'proposals' && <ProposalsTab caseData={caseData} />}
                {designView === 'documents' && <DocumentsTab caseData={caseData} anchor={hash.slice(1)} onChanged={reload} />}
                {designView === 'selections' && <SelectionsPanel caseData={caseData} onChanged={reload} />}
              </>
            )}
            {tab === 'quotes' && (
              <>
                <ViewBar label="報價與變更" views={quoteViews} shown={quoteView} dot={dots.view} onShow={showTab} />
                {quoteView === 'quotes' ? <QuotesTab caseData={caseData} onChanged={reload} /> : <ChangeOrdersTab caseData={caseData} onChanged={reload} />}
              </>
            )}
            {tab === 'payments' && (
              <>
                <ViewBar label="帳務" views={moneyViews} shown={moneyView} dot={dots.view} onShow={showTab} />
                {moneyView === 'payments' && <PaymentsTab caseData={caseData} onChanged={reload} />}
                {moneyView === 'expenses' && <ExpensesTab caseData={caseData} onChanged={reload} prefill={expensePrefill(searchParams)} />}
                {moneyView === 'deposits' && <DepositsTab caseData={caseData} onChanged={reload} />}
              </>
            )}
            {tab === 'site' && (
              <>
                <ViewBar label="工地" views={siteViews} shown={siteView} dot={dots.view} onShow={showTab} />
                {siteView === 'logs' && <SiteLogsTab caseData={caseData} progressLink={progressLink} onShowTab={showTab} />}
                {siteView === 'schedule' && <SiteShortcuts caseId={caseData.id} from={siteView} printable={!caseData.archivedAt && !caseData.acceptedAt} onShowTab={showTab} />}
                {siteView === 'schedule' && <ScheduleTab caseData={caseData} onChanged={reload} onTodosAdded={todosAdded} />}
              </>
            )}
            {tab === 'punch' && <PunchPanel caseData={caseData} onChanged={reload} />}
          </Suspense>
        </div>
      </div>
      {!caseData.archivedAt && <QuickCaptureButton pageCase={caseData} />}
    </main>
  )
}

export default CaseDetailPage
