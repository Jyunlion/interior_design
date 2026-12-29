import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { api } from '../../api/client.ts'
import type { Case, DesignAgreement } from '../../api/types.ts'
import { formatNearDate, formatNearDateTime } from '../../lib/format.ts'
import { openedLabel } from '../../lib/linkOpens.ts'
import ActionBar from '../ActionBar.tsx'
import EmptySketch, { type SketchRow } from '../EmptySketch.tsx'
import ErrorText from '../ErrorText.tsx'
import Money from '../Money.tsx'
import StatusBadge from '../StatusBadge.tsx'
import DocumentQuestions from './DocumentQuestions.tsx'
import { designApi } from '../../api/design.ts'
import { errorMessage } from '../../api/request.ts'
import type { FindOpen } from '../../lib/useLinkOpens.ts'
import { useLinkOpens } from '../../lib/useLinkOpens.ts'

function statusLine(agreement: DesignAgreement, findOpen: FindOpen): string {
  if (agreement.status === 'confirmed') {
    return `${agreement.confirmedBy} ${formatNearDateTime(agreement.confirmedAt)} 簽名`
  }
  if (agreement.status === 'sent' && !agreement.superseded && !agreement.shareToken) {
    return '業主沒有簽這一版'
  }
  return agreement.status === 'sent' ? openedLabel(findOpen('design_agreement', agreement.id)) : `${formatNearDate(agreement.updatedAt)} 修改`
}

function statusLabel(agreement: DesignAgreement): string | undefined {
  if (agreement.status === 'confirmed') {
    return '業主已簽名'
  }
  if (agreement.superseded) {
    return '已換新版'
  }
  if (agreement.status === 'sent' && !agreement.shareToken) {
    return '已停用'
  }
  return agreement.expired ? '已過期' : undefined
}

const sampleRows: SketchRow[] = [
  { name: '簽約', detail: '3/2 已收', end: 'NT$ 45,000', done: true },
  { name: '平面圖定稿', detail: '還沒請款', end: 'NT$ 60,000', done: false },
  { name: '施工圖交付', detail: '還沒請款', end: 'NT$ 45,000', done: false },
]

function DesignAgreementsTab({ caseData, onChanged }: { caseData: Case; onChanged?: () => void }) {
  const [agreements, setAgreements] = useState<DesignAgreement[] | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const navigate = useNavigate()
  const findOpen = useLinkOpens(caseData.id)

  useEffect(() => {
    api
      .listDesignAgreements(caseData.id)
      .then(setAgreements)
      .catch((failure) => setError(errorMessage(failure)))
  }, [caseData.id])

  async function create() {
    setBusy(true)
    try {
      const agreement = await designApi.startDesignAgreement(caseData.id)
      navigate(`/design-agreements/${agreement.id}`)
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

  return (
    <section className="stack">
      <ErrorText message={error} />
      {agreements?.length === 0 && <EmptySketch title="還沒有設計委託單" rows={sampleRows} />}
      {agreements && <DocumentQuestions caseId={caseData.id} clientName={caseData.clientName} kind="design_agreement" versions={agreements} onChanged={onChanged} />}
      {agreements && agreements.length > 0 && (
        <ul className="group">
          {agreements.map((agreement) => (
            <li key={agreement.id}>
              <Link className="group__link" to={`/design-agreements/${agreement.id}`}>
                <span className="group__main">
                  <span className="group__title">
                    第 {agreement.version} 版 <StatusBadge status={agreement.status} label={statusLabel(agreement)} />
                  </span>
                  <span className="muted">{statusLine(agreement, findOpen)}</span>
                </span>
                <span className="group__aside">
                  <Money amount={agreement.total} />
                  <span className="chevron" aria-hidden="true">
                    ›
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {agreements?.length === 0 && (
        <ActionBar>
          <button type="button" className="button button--primary" disabled={busy} onClick={() => void create()}>
            新增設計委託單
          </button>
        </ActionBar>
      )}
    </section>
  )
}

export default DesignAgreementsTab
