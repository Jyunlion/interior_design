import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { api, errorMessage } from '../api/client.ts'
import type { Case } from '../api/types.ts'
import ErrorText from '../components/ErrorText.tsx'
import Money from '../components/Money.tsx'
import PageHeader from '../components/PageHeader.tsx'

function CaseListPage() {
  const [cases, setCases] = useState<Case[] | null>(null)
  const [error, setError] = useState('')
  const navigate = useNavigate()

  useEffect(() => {
    api
      .listCases()
      .then(setCases)
      .catch((failure) => setError(errorMessage(failure)))
  }, [])

  async function handleLogout() {
    await api.logout().catch(() => undefined)
    navigate('/login')
  }

  return (
    <main className="page">
      <PageHeader
        title="案件"
        actions={
          <>
            <Link className="button button--secondary button--small" to="/catalog">
              項目庫
            </Link>
            <button type="button" className="button button--secondary button--small" onClick={handleLogout}>
              登出
            </button>
          </>
        }
      />
      <ErrorText message={error} />
      <Link className="button button--primary button--block" to="/cases/new">
        新增案件
      </Link>
      {cases?.length === 0 && <p className="muted">還沒有案件，先新增一個吧。</p>}
      <ul className="list">
        {cases?.map((c) => (
          <li key={c.id}>
            <Link className="case-card" to={`/cases/${c.id}`}>
              <strong>{c.name}</strong>
              <span className="muted">{[c.clientName, c.address].filter(Boolean).join(' · ')}</span>
              <span className="case-card__meta">
                合約 <Money amount={c.summary.contractTotal} /> · 已收 <Money amount={c.summary.paidTotal} />
              </span>
              <span className="case-card__flags">
                {c.summary.overduePaymentsCount > 0 && <span className="badge badge--overdue">逾期 {c.summary.overduePaymentsCount} 筆</span>}
                {c.summary.changeOrderWarning && <span className="badge badge--warning">追加減超過 20%</span>}
                {c.needsPermit && <span className="badge">需室內裝修許可</span>}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  )
}

export default CaseListPage
