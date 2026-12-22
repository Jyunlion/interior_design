import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { api, errorMessage } from '../api/client.ts'
import type { Case, CaseSummary, Warranty } from '../api/types.ts'
import ChangeOrdersTab from '../components/case/ChangeOrdersTab.tsx'
import DocumentsTab from '../components/case/DocumentsTab.tsx'
import DesignAgreementsTab from '../components/case/DesignAgreementsTab.tsx'
import ProposalsTab from '../components/case/ProposalsTab.tsx'
import MeetingsTab from '../components/case/MeetingsTab.tsx'
import ExpensesTab from '../components/case/ExpensesTab.tsx'
import DepositsTab from '../components/case/DepositsTab.tsx'
import PaymentsTab from '../components/case/PaymentsTab.tsx'
import PunchTab from '../components/case/PunchTab.tsx'
import QuotesTab from '../components/case/QuotesTab.tsx'
import ScheduleTab from '../components/case/ScheduleTab.tsx'
import SelectionsTab from '../components/case/SelectionsTab.tsx'
import CaseClientItems from '../components/case/CaseClientItems.tsx'
import CaseMaterialOrders from '../components/case/CaseMaterialOrders.tsx'
import CaseBeforeAfter from '../components/case/CaseBeforeAfter.tsx'
import CaseClosingPack from '../components/case/CaseClosingPack.tsx'
import CaseFeedback from '../components/case/CaseFeedback.tsx'
import CaseHandover from '../components/case/CaseHandover.tsx'
import SiteLogsTab from '../components/case/SiteLogsTab.tsx'
import ErrorText from '../components/ErrorText.tsx'
import Money from '../components/Money.tsx'
import PageHeader from '../components/PageHeader.tsx'
import CaseBudget from '../components/CaseBudget.tsx'
import CaseNeeds from '../components/CaseNeeds.tsx'
import CaseFinishChanges from '../components/case/CaseFinishChanges.tsx'
import CaseStopDays from '../components/case/CaseStopDays.tsx'
import CaseCrewRequests from '../components/case/CaseCrewRequests.tsx'
import CaseCrewClaims from '../components/case/CaseCrewClaims.tsx'
import CaseTodos from '../components/case/CaseTodos.tsx'
import WaitingOnClient from '../components/case/WaitingOnClient.tsx'
import SettlementPrompt from '../components/case/SettlementPrompt.tsx'
import CaseRefundLine from '../components/case/CaseRefundLine.tsx'
import { netReceived } from '../lib/settlement.ts'
import TapeMeasure from '../components/TapeMeasure.tsx'
import { caseStage } from '../lib/attention.ts'
import { type CaseTabKey, caseTabParam, caseTabs, changeViews, moneyViews, quoteViews, resolveCaseTab, siteViews } from '../lib/caseTabs.ts'
import { permitNotice } from '../lib/permit.ts'
import WarrantyCheckin from '../components/case/WarrantyCheckin.tsx'
import { planStatus } from '../lib/plannedDates.ts'
import { handoverSignedLine } from '../lib/handover.ts'
import { stageSummaryLine } from '../lib/progressStage.ts'
import { todayInTaipei } from '../lib/format.ts'
import { revealTabs } from '../lib/reveal.ts'
import { expensePrefill } from '../lib/expensePrefill.ts'
import { prefetchCasePage } from '../lib/casePrefetch.ts'
import { waitingCrewIssues } from '../lib/crewIssues.ts'
import { materialOrderAlertCount } from '../lib/materialOrders.ts'


function mapUrl(address: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`
}

type TabDot = { className: string; label: string }

function siteIssueDot(summary: CaseSummary): string {
  return waitingCrewIssues(summary) > 0 ? 'tabs__dot tabs__dot--danger' : 'tabs__dot'
}

function tabDot(caseData: Case, key: CaseTabKey): TabDot | null {
  const { summary } = caseData
  const questions = (summary.openQuoteQuestions ?? 0) + (summary.openAgreementQuestions ?? 0)
  if (key === 'quotes' && questions > 0) {
    return { className: 'tabs__dot', label: `業主簽名前的提問 ${questions} 則待回覆` }
  }
  if (key === 'changes' && summary.pendingChangeTotal !== 0) {
    return { className: 'tabs__dot', label: '需要處理' }
  }
  if (key === 'payments' && (summary.pendingTransferReports ?? 0) > 0) {
    return { className: 'tabs__dot', label: '業主已回報匯款，待確認' }
  }
  if (key === 'payments' && (summary.pendingCrewClaims ?? 0) > 0) {
    return { className: 'tabs__dot', label: `師傅請款 ${summary.pendingCrewClaims} 筆待核對` }
  }
  if (key === 'payments' && summary.overduePaymentsCount > 0) {
    return { className: 'tabs__dot tabs__dot--danger', label: '需要處理' }
  }
  if (key === 'payments' && (summary.overdueDeposits ?? 0) > 0) {
    return { className: 'tabs__dot', label: '需要處理' }
  }
  if (key === 'punch' && summary.openPunchItems > 0) {
    return { className: 'tabs__dot', label: '需要處理' }
  }
  if (key === 'site' && (summary.openCrewIssues ?? 0) > 0) {
    return { className: siteIssueDot(summary), label: `師傅回報現場問題 ${summary.openCrewIssues} 件待處理` }
  }
  if (key === 'site' && (summary.openCrewRequests ?? 0) > 0) {
    return { className: 'tabs__dot', label: `師傅要的東西 ${summary.openCrewRequests} 項待處理` }
  }
  if (key === 'site' && (summary.clientItemsDue ?? 0) > 0) {
    return { className: 'tabs__dot', label: `業主自備品 ${summary.clientItemsDue} 項快到期` }
  }
  if (key === 'site' && materialOrderAlertCount(summary) > 0) {
    return { className: 'tabs__dot', label: `材料到貨要追 ${materialOrderAlertCount(summary)} 項` }
  }
  if (key === 'site' && summary.pendingSelections > 0) {
    return { className: 'tabs__dot', label: '需要處理' }
  }
  return null
}

function WarrantyLine({ caseData, warranty, onSent }: { caseData: Case; warranty: Warranty; onSent: () => void }) {
  const period = `保固 ${warranty.startsOn.replaceAll('-', '/')} 起至 ${warranty.endsOn.replaceAll('-', '/')}`
  if (warranty.status === 'expired') {
    return <p className="muted">{period}，已到期</p>
  }
  if (warranty.status === 'expiring') {
    return (
      <div className="notice notice--warning stack">
        <p>
          {period}，剩 {warranty.daysLeft} 天。到期前邀業主檢查一次，有問題請他用進度連結拍照報修。
        </p>
        <WarrantyCheckin caseData={caseData} warranty={warranty} onSent={onSent} />
      </div>
    )
  }
  return <p className="muted">{period}</p>
}

function PermitLine({ caseData }: { caseData: Case }) {
  const stage = caseStage(caseData)
  const notice = permitNotice(caseData.permitStage, stage === 'building', stage === 'done')
  return (
    <p className={notice.warning ? 'notice notice--warning' : 'notice'}>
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
  const { tab, siteView, moneyView, changeView, quoteView } = resolveCaseTab(searchParams.get('tab'))
  const [caseData, setCaseData] = useState<Case | null>(null)
  const [error, setError] = useState('')
  const tabsAnchor = useRef<HTMLDivElement>(null)
  const [todosVersion, setTodosVersion] = useState(0)
  const [tabSwitches, setTabSwitches] = useState(0)
  const [firstView] = useState(() => resolveCaseTab(searchParams.get('tab')))

  useEffect(() => {
    if (tabSwitches > 0) {
      revealTabs(tabsAnchor.current)
    }
  }, [tabSwitches])

  function showTab(param: string) {
    setSearchParams({ tab: param }, { replace: true })
    setTabSwitches((count) => count + 1)
  }

  const reload = useCallback(() => {
    api
      .getCase(caseId)
      .then(setCaseData)
      .catch((failure) => setError(errorMessage(failure)))
  }, [caseId])

  useEffect(() => prefetchCasePage(caseId, firstView), [caseId, firstView])
  useEffect(reload, [reload])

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
              撥打電話
            </a>
          )}
          {caseData.address && (
            <a className="chip-link" href={mapUrl(caseData.address)} target="_blank" rel="noreferrer">
              開啟地圖
            </a>
          )}
        </div>
        {caseData.stage && caseData.stage.phase !== 'accepted' && (
          <p className="case-head__stage" role="group" aria-label="工程階段">
            {stageSummaryLine(caseData.stage)}
          </p>
        )}
        {caseData.handoverSignedAt && <p className="case-head__stage">{handoverSignedLine(caseData.handoverSignedAt)}</p>}
        {plan && <p className={plan.late ? 'text-warning' : 'muted'}>{plan.text}</p>}
        <CaseFinishChanges caseData={caseData} />
        <CaseStopDays caseId={caseData.id} finishOn={caseData.finishOn} calendar={caseData.workCalendar} />
        <CaseBudget caseData={caseData} onShowChanges={() => showTab(caseTabParam('changes'))} />
        {summary.contractTotal > 0 && tab !== 'payments' && <TapeMeasure total={summary.contractTotal} filled={netReceived(summary)} />}
        <CaseRefundLine caseId={caseData.id} summary={summary} showRefunded={summary.contractTotal > 0 && tab !== 'payments'} />
        {summary.contractTotal === 0 && <p className="hint">業主確認報價後，這裡會顯示工程款收款進度。</p>}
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
        {(summary.pendingTransferReports ?? 0) > 0 && tab !== 'payments' && (
          <p className="notice notice--action" role="status">
            <span>業主已回報匯款，待確認{(summary.pendingTransferReports ?? 0) > 1 ? `（${summary.pendingTransferReports} 筆）` : ''}</span>
            <button type="button" className="button button--secondary button--small" onClick={() => showTab(caseTabParam('payments'))}>
              到帳務確認收款
            </button>
          </p>
        )}
        {summary.overduePaymentsCount > 0 && <p className="error-text">有 {summary.overduePaymentsCount} 筆請款逾期未付，到「帳務」確認。</p>}
        {summary.changeOrderWarning && (
          <p className="notice notice--warning">追加減已超過原報價 20%，依定型化契約草案需業主另行同意，建議與業主確認預算。</p>
        )}
        {caseData.warranty && <WarrantyLine caseData={caseData} warranty={caseData.warranty} onSent={reload} />}
        {caseData.needsPermit && <PermitLine caseData={caseData} />}
      </section>
      <CaseNeeds notes={caseData.notes} />
      {!caseData.archivedAt && <SettlementPrompt caseData={caseData} />}
      {!caseData.archivedAt && <WaitingOnClient caseData={caseData} />}
      {!caseData.archivedAt && <CaseTodos key={`todos-${todosVersion}`} caseId={caseData.id} startOn={caseData.startOn} finishOn={caseData.finishOn} onChanged={reload} />}
      {!caseData.archivedAt && <CaseCrewRequests caseId={caseData.id} onChanged={reload} />}
      {!caseData.archivedAt && <CaseCrewClaims caseId={caseData.id} onChanged={reload} />}
      <div ref={tabsAnchor} className="tabs-anchor" />
      <nav className="tabs" role="tablist">
        {caseTabs.map((t) => {
          const dot = tabDot(caseData, t.key)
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
              {dot && <span className={dot.className} aria-label={dot.label} />}
            </button>
          )
        })}
      </nav>
      <div className="case-tab-panel">
        {tab === 'quotes' && (
          <>
            <div className="segmented" role="group" aria-label="報價、設計委託與提案">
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
            {changeView === 'changes' ? <ChangeOrdersTab caseData={caseData} onChanged={reload} /> : <MeetingsTab caseData={caseData} onChanged={reload} />}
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
                  {v.key === 'deposits' && (caseData.summary.overdueDeposits ?? 0) > 0 && <span className="tabs__dot" aria-label="有到期未退的押金" />}
                </button>
              ))}
            </div>
            {moneyView === 'payments' && <PaymentsTab caseData={caseData} onChanged={reload} />}
            {moneyView === 'expenses' && <ExpensesTab caseData={caseData} onChanged={reload} prefill={expensePrefill(searchParams)} />}
            {moneyView === 'deposits' && <DepositsTab caseData={caseData} onChanged={reload} />}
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
                  {v.key === 'schedule' && (caseData.summary.openCrewIssues ?? 0) > 0 && <span className={siteIssueDot(caseData.summary)} aria-label="有待處理的現場問題" />}
                  {v.key === 'selections' && caseData.summary.pendingSelections > 0 && <span className="tabs__dot" aria-label="有待業主確認的選材" />}
                  {v.key === 'selections' && caseData.summary.pendingSelections === 0 && (caseData.summary.clientItemsDue ?? 0) > 0 && (
                    <span className="tabs__dot" aria-label="業主自備品快到期" />
                  )}
                  {v.key === 'selections' && caseData.summary.pendingSelections === 0 && !caseData.summary.clientItemsDue && materialOrderAlertCount(caseData.summary) > 0 && (
                    <span className="tabs__dot" aria-label="材料到貨要追" />
                  )}
                </button>
              ))}
            </div>
            {siteView === 'logs' && <SiteLogsTab caseData={caseData} />}
            {siteView === 'schedule' && <ScheduleTab caseData={caseData} onChanged={reload} onTodosAdded={() => setTodosVersion((version) => version + 1)} />}
            {siteView === 'selections' && (
              <>
                <SelectionsTab caseData={caseData} onChanged={reload} />
                {!caseData.archivedAt && <CaseClientItems caseData={caseData} onChanged={reload} />}
                {!caseData.archivedAt && <CaseMaterialOrders caseData={caseData} onChanged={reload} />}
              </>
            )}
            {siteView === 'documents' && <DocumentsTab caseData={caseData} onTodosAdded={() => setTodosVersion((version) => version + 1)} />}
          </>
        )}
        {tab === 'punch' && (
          <>
            <PunchTab caseData={caseData} onChanged={reload} />
            <CaseHandover caseData={caseData} />
            <CaseClosingPack caseData={caseData} />
            <CaseFeedback caseData={caseData} />
            <CaseBeforeAfter caseData={caseData} />
          </>
        )}
      </div>
    </main>
  )
}

export default CaseDetailPage
