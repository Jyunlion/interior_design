import { Suspense, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useParams, useSearchParams } from 'react-router'
import { api, errorMessage } from '../api/client.ts'
import type { Case, Warranty } from '../api/types.ts'
import ChangeOrdersTab from '../components/case/ChangeOrdersTab.tsx'
import DesignAgreementsTab from '../components/case/DesignAgreementsTab.tsx'
import ProposalsTab from '../components/case/ProposalsTab.tsx'
import QuotesTab from '../components/case/QuotesTab.tsx'
import SiteLogsTab from '../components/case/SiteLogsTab.tsx'
import { DepositsTab, DesignScheduleTab, DesignStageBlock, DocumentsTab, ExpensesTab, MeetingsTab, PaymentsTab, preloadCaseTab, PunchPanel, ScheduleTab, SelectionsPanel } from '../components/case/lazyTabs.ts'
import ErrorText from '../components/ErrorText.tsx'
import Money from '../components/Money.tsx'
import PageHeader from '../components/PageHeader.tsx'
import ShareActions from '../components/ShareActions.tsx'
import FinalDesignLink from '../components/case/FinalDesignLink.tsx'
import CaseBudget from '../components/CaseBudget.tsx'
import CaseNeeds from '../components/CaseNeeds.tsx'
import CaseFinishChanges from '../components/case/CaseFinishChanges.tsx'
import CaseStopDays from '../components/case/CaseStopDays.tsx'
import CaseCrewRequests from '../components/case/CaseCrewRequests.tsx'
import CaseCrewClaims from '../components/case/CaseCrewClaims.tsx'
import CaseAlerts from '../components/case/CaseAlerts.tsx'
import CaseTodos from '../components/case/CaseTodos.tsx'
import WaitingOnClient from '../components/case/WaitingOnClient.tsx'
import SettlementPrompt from '../components/case/SettlementPrompt.tsx'
import CaseRefundLine from '../components/case/CaseRefundLine.tsx'
import { netReceived } from '../lib/settlement.ts'
import TapeMeasure from '../components/TapeMeasure.tsx'
import { caseStage, waitingClientAnchor } from '../lib/attention.ts'
import { crewClaimsAnchor } from '../lib/crewClaims.ts'
import { crewRequestsAnchor } from '../lib/crewRequests.ts'
import type { CaseSection } from '../lib/caseAlerts.ts'
import { useCaseAlerts } from '../lib/useCaseAlerts.ts'
import { useCaseSection } from '../lib/useCaseSection.ts'
import { caseTodosAnchor } from '../lib/todos.ts'
import { warrantyCheckinAnchor } from '../lib/warranty.ts'
import { type CaseTabKey, caseTabParam, caseTabs, changeViews, moneyViews, quoteViews, resolveCaseTab, siteViews } from '../lib/caseTabs.ts'
import { permitNotice } from '../lib/permit.ts'
import WarrantyCheckin from '../components/case/WarrantyCheckin.tsx'
import { planStatus } from '../lib/plannedDates.ts'
import { handoverSignedLine } from '../lib/handover.ts'
import { visibleDesignStage } from '../lib/designStage.ts'
import { designerStageLine, firstCrewStage } from '../lib/progressStage.ts'
import { todayInTaipei } from '../lib/format.ts'
import { revealTabs } from '../lib/reveal.ts'
import { expensePrefill } from '../lib/expensePrefill.ts'
import { prefetchCasePage } from '../lib/casePrefetch.ts'
import { progressMessage } from '../lib/clientMessages.ts'
import { useProgressLink } from '../lib/useProgressLink.ts'
import { selectionsToOrderCount } from '../lib/todayTasks.ts'
import { materialOrderAlertCount } from '../lib/materialOrders.ts'
import { useFreshLoad } from '../lib/useFreshLoad.ts'

const tabLoading = <p className="muted">載入中…</p>

function mapUrl(address: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`
}

const sectionNames: Record<CaseSection, string> = {
  'waiting-client': '等業主處理',
  'case-todos': '待辦',
  'crew-requests': '師傅要的東西',
  'crew-claims': '師傅請款',
  'warranty-checkin': '保固',
}

function tabDotLabel(caseData: Case, key: CaseTabKey): string {
  const { summary } = caseData
  const questions = (summary.openQuoteQuestions ?? 0) + (summary.openAgreementQuestions ?? 0) + (summary.openContractQuestions ?? 0)
  if (key === 'quotes' && questions > 0) {
    return `業主簽名前的提問 ${questions} 則待回覆`
  }
  if (key === 'changes' && summary.pendingChangeTotal !== 0) {
    return '需要處理'
  }
  if (key === 'payments' && (summary.pendingTransferReports ?? 0) > 0) {
    return '業主已回報匯款，待確認'
  }
  if (key === 'payments' && (summary.pendingCrewClaims ?? 0) > 0) {
    return `師傅請款 ${summary.pendingCrewClaims} 筆待核對`
  }
  if (key === 'payments' && summary.overduePaymentsCount > 0) {
    return '需要處理'
  }
  if (key === 'payments' && (summary.overdueDeposits ?? 0) > 0) {
    return '需要處理'
  }
  if (key === 'punch' && summary.openPunchItems > 0) {
    return '需要處理'
  }
  if (key === 'site' && (summary.openCrewIssues ?? 0) > 0) {
    return `師傅回報現場問題 ${summary.openCrewIssues} 件待處理`
  }
  if (key === 'site' && (summary.openCrewRequests ?? 0) > 0) {
    return `師傅要的東西 ${summary.openCrewRequests} 項待處理`
  }
  if (key === 'site' && (summary.clientItemsDue ?? 0) > 0) {
    return `業主自備品 ${summary.clientItemsDue} 項快到期`
  }
  if (key === 'site' && materialOrderAlertCount(summary) > 0) {
    return `材料到貨要追 ${materialOrderAlertCount(summary)} 項`
  }
  if (key === 'site' && summary.pendingSelections > 0) {
    return '需要處理'
  }
  return ''
}

function warrantyPeriod(warranty: Warranty): string {
  return `保固 ${warranty.startsOn.replaceAll('-', '/')} 起至 ${warranty.endsOn.replaceAll('-', '/')}`
}

function ExpiringWarranty({ caseData, warranty, onSent }: { caseData: Case; warranty: Warranty; onSent: () => void }) {
  return (
    <div className="notice notice--warning stack">
      <p>
        {warrantyPeriod(warranty)}，剩 {warranty.daysLeft} 天。到期前邀業主檢查一次，有問題請他用進度連結拍照報修。
      </p>
      <WarrantyCheckin caseData={caseData} warranty={warranty} onSent={onSent} />
    </div>
  )
}

function PermitLine({ caseData }: { caseData: Case }) {
  const stage = caseStage(caseData)
  const notice = permitNotice(caseData.permitStage, stage === 'building', stage === 'done')
  if (notice.warning) {
    return null
  }
  return (
    <p className="muted">
      {notice.text}
      {caseData.permitStage !== 'certified' && (
        <>
          {' '}
          <Link to={`/cases/${caseData.id}/edit`}>更新許可進度</Link>
        </>
      )}
    </p>
  )
}

function CaseDetailPage() {
  const caseId = Number(useParams().caseId)
  const [searchParams, setSearchParams] = useSearchParams()
  const { hash } = useLocation()
  const { tab, siteView, moneyView, changeView, quoteView } = resolveCaseTab(searchParams.get('tab'))
  const [caseData, setCaseData] = useState<Case | null>(null)
  const [error, setError] = useState('')
  const tabsAnchor = useRef<HTMLDivElement>(null)
  const [todosVersion, setTodosVersion] = useState(0)
  const askedTab = useRef('')
  const { alerts, report, hasContent } = useCaseAlerts(caseData)
  const { section, openSection, toggleInPlace, closeSection } = useCaseSection(alerts)
  const progressLink = useProgressLink(caseId)
  const [firstView] = useState(() => resolveCaseTab(searchParams.get('tab')))

  const shownTab = searchParams.get('tab') ?? ''
  useEffect(() => {
    if (askedTab.current && askedTab.current === shownTab) {
      askedTab.current = ''
      revealTabs(tabsAnchor.current)
    }
  }, [shownTab])

  function showTab(param: string) {
    if (param === shownTab) {
      revealTabs(tabsAnchor.current)
      return
    }
    askedTab.current = param
    setSearchParams({ tab: param }, { replace: true })
  }

  const { load: reload } = useFreshLoad(caseId, () => api.getCase(caseId), setCaseData, (failure) => setError(errorMessage(failure)))

  useEffect(() => preloadCaseTab(firstView), [firstView])
  useEffect(() => prefetchCasePage(caseId, firstView), [caseId, firstView])

  if (!caseData) {
    return (
      <main className="page">
        <PageHeader title="案件" backTo="/" />
        <ErrorText message={error} />
      </main>
    )
  }

  const { summary } = caseData
  const changeTotal = summary.approvedChangeTotal + summary.pendingChangeTotal
  const plan = planStatus(caseData, todayInTaipei())
  const designStage = visibleDesignStage(caseData)
  const stageLine = designStage && caseData.stage ? firstCrewStage(caseData.stage) : caseData.stage
  const shownAlerts = tab === 'payments' ? alerts.filter((alert) => alert.key !== 'transfers') : alerts
  return (
    <main className="page page--with-bar">
      <PageHeader
        title={caseData.name}
        backTo={caseData.archivedAt ? '/?archived=true' : '/'}
        actions={
          <Link className="button button--quiet button--small" to={`/cases/${caseId}/edit`}>
            編輯
          </Link>
        }
      />
      {caseData.archivedAt && (
        <p className="notice notice--warning">
          此案件已封存，不會出現在案件列表。<Link to={`/cases/${caseId}/edit`}>到編輯頁還原或永久刪除</Link>
        </p>
      )}
      <section className="case-head">
        {caseData.address && <p className="muted">{caseData.address}</p>}
        <div className="case-head__contact">
          {caseData.clientName && <strong className="case-head__client">{caseData.clientName}</strong>}
          {caseData.clientPhone && (
            <a className="chip-link" href={`tel:${caseData.clientPhone.replace(/[^\d+]/g, '')}`}>
              電話
            </a>
          )}
          {caseData.address && (
            <a className="chip-link" href={mapUrl(caseData.address)} target="_blank" rel="noreferrer">
              地圖
            </a>
          )}
          {!progressLink.shown && (
            <button type="button" className="chip-link" onClick={() => void progressLink.show()}>
              業主進度連結
            </button>
          )}
        </div>
        <ErrorText reveal message={progressLink.error} />
        {progressLink.shown && (
          <ShareActions
            reveal
            token={progressLink.token}
            title="業主進度連結"
            message={progressMessage(caseData, caseStage(caseData) === 'quoting')}
            onRevoke={() => void progressLink.revoke()}
            onClose={progressLink.hide}
          />
        )}
      </section>
      <CaseAlerts alerts={shownAlerts} openSection={section} onOpenSection={openSection} onCloseSection={closeSection} onShowTab={showTab} />
      {!caseData.archivedAt && (
        <>
          <SettlementPrompt caseData={caseData} onAlerts={report} />
          <WaitingOnClient caseData={caseData} open={section === waitingClientAnchor} onAlerts={report} />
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
      {designStage && (
        <Suspense fallback={<div className="design-stage-space" />}>
          <DesignStageBlock caseData={caseData} stage={designStage} onShowTab={showTab} onChanged={setCaseData} onReturn={reload} />
        </Suspense>
      )}
      <section className="case-head">
        {stageLine && stageLine.phase !== 'accepted' && (
          <p className="case-head__stage" role="group" aria-label="工程階段">
            {designerStageLine(stageLine, caseData.unscheduledTrades)}
          </p>
        )}
        {caseData.handoverSignedAt && <p className="case-head__stage">{handoverSignedLine(caseData.handoverSignedAt)}</p>}
        {plan && <p className={plan.late ? 'text-warning' : 'muted'}>{plan.text}</p>}
        <CaseFinishChanges caseData={caseData} />
        <CaseStopDays caseId={caseData.id} finishOn={caseData.finishOn} calendar={caseData.workCalendar} />
        <CaseBudget caseData={caseData} onShowChanges={() => showTab(caseTabParam('changes'))} />
        {summary.contractTotal > 0 && tab !== 'payments' && <TapeMeasure total={summary.contractTotal} filled={netReceived(summary)} />}
        {summary.contractTotal > 0 && tab !== 'payments' && <CaseRefundLine summary={summary} />}
        {summary.contractTotal === 0 && !designStage && <p className="hint">業主確認報價後，這裡會顯示工程款收款進度。</p>}
        {(summary.designPaidTotal ?? 0) > 0 && (
          <p className="muted">
            另收設計費 <Money amount={summary.designPaidTotal ?? 0} />，不計入工程款{caseData.budget && caseData.budgetQuote ? '和預算' : ''}
          </p>
        )}
        {changeTotal !== 0 && (
          <p className={summary.changeOrderWarning ? 'text-warning' : 'muted'}>
            {summary.pendingChangeTotal !== 0 ? '追加減（含待簽）' : '追加減'} <Money amount={changeTotal} />，佔原報價 {summary.changeOrderPercent.toFixed(1)}%
          </p>
        )}
        {caseData.warranty && caseData.warranty.status !== 'expiring' && (
          <p className="muted">
            {warrantyPeriod(caseData.warranty)}
            {caseData.warranty.status === 'expired' ? '，已到期' : ''}
          </p>
        )}
        {caseData.needsPermit && <PermitLine caseData={caseData} />}
      </section>
      <CaseNeeds notes={caseData.notes} />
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
      <div ref={tabsAnchor} className="tabs-anchor" />
      <nav className="tabs" role="tablist">
        {caseTabs.map((t) => {
          const dot = tabDotLabel(caseData, t.key)
          return (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={tab === t.key}
              className={`tabs__tab${tab === t.key ? ' tabs__tab--active' : ''}`}
              onClick={() => showTab(caseTabParam(t.key))}
            >
              {t.label}
              {dot && <span className="tabs__dot" role="img" aria-label={dot} />}
            </button>
          )
        })}
      </nav>
      <div className="case-tab-panel" data-tab-content>
        {tab === 'quotes' && (
          <>
            <div className="segmented" role="group" aria-label="報價、設計委託、提案與時程">
              {quoteViews.map((v) => (
                <button
                  key={v.key}
                  type="button"
                  aria-pressed={quoteView === v.key}
                  className={`segmented__option${quoteView === v.key ? ' segmented__option--active' : ''}`}
                  onClick={() => showTab(v.key)}
                >
                  {v.label}
                </button>
              ))}
            </div>
            {quoteView === 'quotes' && <QuotesTab caseData={caseData} onChanged={reload} />}
            {quoteView === 'design-agreement' && <DesignAgreementsTab caseData={caseData} onChanged={reload} />}
            {quoteView === 'proposals' && <ProposalsTab caseData={caseData} />}
            {quoteView === 'design-steps' && (
              <Suspense fallback={tabLoading}>
                <DesignScheduleTab caseData={caseData} onChanged={reload} />
              </Suspense>
            )}
          </>
        )}
        {tab === 'changes' && (
          <>
            <div className="segmented" role="group" aria-label="變更與會議">
              {changeViews.map((v) => (
                <button
                  key={v.key}
                  type="button"
                  aria-pressed={changeView === v.key}
                  className={`segmented__option${changeView === v.key ? ' segmented__option--active' : ''}`}
                  onClick={() => showTab(v.key)}
                >
                  {v.label}
                </button>
              ))}
            </div>
            {changeView === 'changes' && <ChangeOrdersTab caseData={caseData} onChanged={reload} />}
            <Suspense fallback={tabLoading}>{changeView === 'meetings' && <MeetingsTab caseData={caseData} onChanged={reload} />}</Suspense>
          </>
        )}
        {tab === 'payments' && (
          <>
            <div className="segmented" role="group" aria-label="帳務">
              {moneyViews.map((v) => (
                <button
                  key={v.key}
                  type="button"
                  aria-pressed={moneyView === v.key}
                  className={`segmented__option${moneyView === v.key ? ' segmented__option--active' : ''}`}
                  onClick={() => showTab(v.key)}
                >
                  {v.label}
                  {v.key === 'deposits' && (caseData.summary.overdueDeposits ?? 0) > 0 && <span className="tabs__dot" role="img" aria-label="有到期未退的押金" />}
                </button>
              ))}
            </div>
            <Suspense fallback={tabLoading}>
              {moneyView === 'payments' && <PaymentsTab caseData={caseData} onChanged={reload} />}
              {moneyView === 'expenses' && <ExpensesTab caseData={caseData} onChanged={reload} prefill={expensePrefill(searchParams)} />}
              {moneyView === 'deposits' && <DepositsTab caseData={caseData} onChanged={reload} />}
            </Suspense>
          </>
        )}
        {tab === 'site' && (
          <>
            <div className="segmented" role="group" aria-label="工地">
              {siteViews.map((v) => (
                <button
                  key={v.key}
                  type="button"
                  aria-pressed={siteView === v.key}
                  className={`segmented__option${siteView === v.key ? ' segmented__option--active' : ''}`}
                  onClick={() => showTab(v.key)}
                >
                  {v.label}
                  {v.key === 'schedule' && (caseData.summary.openCrewIssues ?? 0) > 0 && <span className="tabs__dot" role="img" aria-label="有待處理的現場問題" />}
                  {v.key === 'selections' && caseData.summary.pendingSelections > 0 && <span className="tabs__dot" role="img" aria-label="有待業主確認的選材" />}
                  {v.key === 'selections' && caseData.summary.pendingSelections === 0 && (caseData.summary.clientItemsDue ?? 0) > 0 && (
                    <span className="tabs__dot" role="img" aria-label="業主自備品快到期" />
                  )}
                  {v.key === 'selections' && caseData.summary.pendingSelections === 0 && !caseData.summary.clientItemsDue && (selectionsToOrderCount(caseData.summary) > 0 || materialOrderAlertCount(caseData.summary) > 0) && (
                    <span className="tabs__dot" role="img" aria-label={selectionsToOrderCount(caseData.summary) > 0 ? '選材該下訂' : '材料到貨要追'} />
                  )}
                </button>
              ))}
            </div>
            <FinalDesignLink caseId={caseData.id} from={siteView} />
            {siteView === 'logs' && <SiteLogsTab caseData={caseData} progressLink={progressLink} />}
            <Suspense fallback={tabLoading}>
              {siteView === 'schedule' && <ScheduleTab caseData={caseData} onChanged={reload} onTodosAdded={() => setTodosVersion((version) => version + 1)} />}
              {siteView === 'selections' && <SelectionsPanel caseData={caseData} onChanged={reload} />}
              {siteView === 'documents' && <DocumentsTab caseData={caseData} anchor={hash.slice(1)} onChanged={reload} onTodosAdded={() => setTodosVersion((version) => version + 1)} />}
            </Suspense>
          </>
        )}
        {tab === 'punch' && (
          <Suspense fallback={tabLoading}>
            <PunchPanel caseData={caseData} onChanged={reload} />
          </Suspense>
        )}
      </div>
    </main>
  )
}

export default CaseDetailPage
