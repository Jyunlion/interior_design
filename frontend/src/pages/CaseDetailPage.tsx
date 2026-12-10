import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { api, errorMessage } from '../api/client.ts'
import type { Case } from '../api/types.ts'
import CaseLifecycle from '../components/case/CaseLifecycle.tsx'
import ChangeOrdersTab from '../components/case/ChangeOrdersTab.tsx'
import PaymentsTab from '../components/case/PaymentsTab.tsx'
import QuotesTab from '../components/case/QuotesTab.tsx'
import SiteLogsTab from '../components/case/SiteLogsTab.tsx'
import ErrorText from '../components/ErrorText.tsx'
import Money from '../components/Money.tsx'
import PageHeader from '../components/PageHeader.tsx'

const tabs = [
  { key: 'quotes', label: '報價' },
  { key: 'changes', label: '變更單' },
  { key: 'payments', label: '請款' },
  { key: 'logs', label: '日誌' },
] as const

type TabKey = (typeof tabs)[number]['key']

function CaseDetailPage() {
  const caseId = Number(useParams().caseId)
  const [searchParams, setSearchParams] = useSearchParams()
  const tab = (tabs.find((t) => t.key === searchParams.get('tab'))?.key ?? 'quotes') as TabKey
  const [caseData, setCaseData] = useState<Case | null>(null)
  const [error, setError] = useState('')
  const navigate = useNavigate()

  const reload = useCallback(() => {
    api
      .getCase(caseId)
      .then(setCaseData)
      .catch((failure) => setError(errorMessage(failure)))
  }, [caseId])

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
  return (
    <main className="page">
      <PageHeader
        title={caseData.name}
        backTo="/"
        actions={
          <Link className="button button--secondary button--small" to={`/cases/${caseId}/edit`}>
            編輯
          </Link>
        }
      />
      {caseData.archivedAt && <p className="notice notice--warning">此案件已封存，不會出現在案件列表。可在頁面最下方還原或永久刪除。</p>}
      <section className="summary">
        <p className="muted">{[caseData.clientName, caseData.clientPhone, caseData.address].filter(Boolean).join(' · ')}</p>
        <dl className="summary__grid">
          <div>
            <dt>合約金額</dt>
            <dd>
              <Money amount={summary.contractTotal} />
            </dd>
          </div>
          <div>
            <dt>已收款</dt>
            <dd>
              <Money amount={summary.paidTotal} />
            </dd>
          </div>
          <div>
            <dt>追加減（含待簽）</dt>
            <dd className={summary.changeOrderWarning ? 'text-warning' : undefined}>
              <Money amount={summary.approvedChangeTotal + summary.pendingChangeTotal} />（{summary.changeOrderPercent.toFixed(1)}%）
            </dd>
          </div>
          <div>
            <dt>逾期請款</dt>
            <dd className={summary.overduePaymentsCount > 0 ? 'text-danger' : undefined}>{summary.overduePaymentsCount} 筆</dd>
          </div>
        </dl>
        {summary.changeOrderWarning && (
          <p className="notice notice--warning">追加減已超過原報價 20%，依定型化契約草案需業主另行同意，建議與業主確認預算。</p>
        )}
        {caseData.needsPermit && <p className="notice">此案需申請室內裝修許可，請確認已取得施工許可再開工。</p>}
      </section>
      <nav className="tabs" role="tablist">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            className={`tabs__tab${tab === t.key ? ' tabs__tab--active' : ''}`}
            onClick={() => setSearchParams({ tab: t.key }, { replace: true })}
          >
            {t.label}
          </button>
        ))}
      </nav>
      {tab === 'quotes' && <QuotesTab caseData={caseData} />}
      {tab === 'changes' && <ChangeOrdersTab caseData={caseData} />}
      {tab === 'payments' && <PaymentsTab caseData={caseData} onChanged={reload} />}
      {tab === 'logs' && <SiteLogsTab caseData={caseData} />}
      <CaseLifecycle
        caseData={caseData}
        onChanged={setCaseData}
        onDeleted={() => navigate('/', { replace: true })}
      />
    </main>
  )
}

export default CaseDetailPage
