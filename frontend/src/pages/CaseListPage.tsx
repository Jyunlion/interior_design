import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { api, errorMessage } from '../api/client.ts'
import type { Case } from '../api/types.ts'
import ErrorText from '../components/ErrorText.tsx'
import Money from '../components/Money.tsx'
import PageHeader from '../components/PageHeader.tsx'

function CaseListPage() {
  const [cases, setCases] = useState<Case[] | null>(null)
  const [error, setError] = useState('')
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const archived = searchParams.get('archived') === 'true'

  useEffect(() => {
    api
      .listCases(archived)
      .then(setCases)
      .catch((failure) => setError(errorMessage(failure)))
  }, [archived])

  async function handleLogout() {
    await api.logout().catch(() => undefined)
    navigate('/login')
  }

  return (
    <main className="page">
      <PageHeader
        title={archived ? '已封存案件' : '案件'}
        backTo={archived ? '/' : undefined}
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
      {!archived && (
        <Link className="button button--primary button--block" to="/cases/new">
          新增案件
        </Link>
      )}
      {cases?.length === 0 && <p className="muted">{archived ? '沒有已封存的案件。' : '還沒有案件，先新增一個吧。'}</p>}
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
      {!archived && (
        <button type="button" className="button button--secondary button--block" onClick={() => setSearchParams({ archived: 'true' })}>
          查看已封存案件
        </button>
      )}
    </main>
  )
}

export default CaseListPage
