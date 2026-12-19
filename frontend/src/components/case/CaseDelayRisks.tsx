import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { api, errorMessage } from '../../api/client.ts'
import type { Case, DelayRisk } from '../../api/types.ts'
import { crewDoneReminder, delayRiskAnchor, delayRiskText } from '../../lib/delayRisk.ts'
import { scrollBehavior } from '../../lib/reveal.ts'
import { scheduleAnchor } from '../../lib/schedule.ts'
import { shareUrl } from '../../lib/share.ts'
import ErrorText from '../ErrorText.tsx'
import ShareActions from '../ShareActions.tsx'

function CaseDelayRisks({ caseData }: { caseData: Case }) {
  const risks = caseData.summary?.delayRisks ?? []
  const { hash } = useLocation()
  const ref = useRef<HTMLElement>(null)
  const shown = risks.length > 0

  useEffect(() => {
    if (shown && hash === `#${delayRiskAnchor}`) {
      ref.current?.scrollIntoView?.({ block: 'start', behavior: scrollBehavior() })
    }
  }, [shown, hash])

  if (!shown) {
    return null
  }
  const finishAtRisk = risks.some((risk) => risk.kind !== 'unreported')
  return (
    <section ref={ref} id={delayRiskAnchor} className="notice notice--warning stack" aria-label="可能延誤">
      <strong>可能延誤</strong>
      <ul className="group">
        {risks.map((risk) => (
          <DelayRiskRow key={`${risk.kind}-${risk.assignmentId ?? 0}`} caseData={caseData} risk={risk} />
        ))}
      </ul>
      {finishAtRisk && (
        <div className="stack">
          <Link className="button button--secondary button--small" to={`/cases/${caseData.id}/edit`}>
            調整完工日
          </Link>
          <p className="hint">改完工日要寫原因，會記進工期調整紀錄，業主的進度連結也看得到。業主連結會顯示排程晚於完工日。</p>
        </div>
      )}
    </section>
  )
}

function DelayRiskRow({ caseData, risk }: { caseData: Case; risk: DelayRisk }) {
  const [token, setToken] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function createLink(assignmentId: number) {
    setBusy(true)
    try {
      const link = await api.crewAssignmentLink(assignmentId)
      setToken(link.token)
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  const assignmentId = risk.assignmentId
  return (
    <li className="group__item stack">
      <span>{delayRiskText(risk)}</span>
      {assignmentId !== undefined && (
        <div className="button-row">
          {risk.kind === 'unreported' && !token && (
            <button type="button" className="button button--line button--small" disabled={busy} onClick={() => void createLink(assignmentId)}>
              LINE 提醒師傅
            </button>
          )}
          <Link className="button button--quiet button--small" to={`/cases/${caseData.id}?tab=schedule#${scheduleAnchor(assignmentId)}`}>
            看這筆排程
          </Link>
        </div>
      )}
      <ErrorText message={error} />
      {token && (
        <ShareActions token={token} title="提醒師傅回報完工" previewLabel="預覽師傅畫面" message={crewDoneReminder(caseData.name, risk, shareUrl(token))} />
      )}
    </li>
  )
}

export default CaseDelayRisks
