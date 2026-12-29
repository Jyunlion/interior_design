import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router'
import type { Case, CaseCrewAssignment, DelayRisk, FinishChange } from '../../api/types.ts'
import { crewDoneReminder, delayRiskAnchor, delayRiskText, suggestedFinishOn } from '../../lib/delayRisk.ts'
import { latestFinishChange } from '../../lib/finishNotice.ts'
import { formatPlanDay } from '../../lib/plannedDates.ts'
import { revealWhenSettled } from '../../lib/reveal.ts'
import { shareUrl } from '../../lib/share.ts'
import { useFieldError } from '../../lib/useFieldError.ts'
import ErrorText from '../ErrorText.tsx'
import ShareActions from '../ShareActions.tsx'
import FinishChangeNotice from './FinishChangeNotice.tsx'
import { useKeepTyping } from '../../lib/unsavedEdits.ts'
import { casePageApi } from '../../api/casePage.ts'
import { casesApi } from '../../api/cases.ts'
import { errorMessage } from '../../api/request.ts'
import { formatDay } from '../../lib/dateText.ts'
import { scheduleAnchor } from '../../lib/casePlaces.ts'
import SeenBy from '../SeenBy.tsx'

type Props = {
  caseData: Case
  assignments?: CaseCrewAssignment[] | null
  onChanged?: () => void
}

function CaseDelayRisks({ caseData, assignments, onChanged }: Props) {
  const risks = caseData.summary?.delayRisks ?? []
  const { hash } = useLocation()
  const ref = useRef<HTMLElement>(null)
  const [adjusting, setAdjusting] = useState(false)
  const [saved, setSaved] = useState<FinishChange | null>(null)
  const shown = risks.length > 0 || saved !== null

  useEffect(() => {
    if (shown && hash === `#${delayRiskAnchor}` && ref.current) {
      return revealWhenSettled(ref.current)
    }
  }, [shown, hash])

  if (!shown) {
    return null
  }
  const finishAtRisk = risks.some((risk) => risk.kind !== 'unreported')
  return (
    <section ref={ref} id={delayRiskAnchor} className="stack" aria-label="可能延誤">
      <strong>可能延誤</strong>
      {risks.length > 0 && (
        <ul className="delay-risks">
          {risks.map((risk) => (
            <DelayRiskRow key={`${risk.kind}-${risk.assignmentId ?? 0}`} caseData={caseData} risk={risk} />
          ))}
        </ul>
      )}
      {saved ? (
        <div className="stack" role="status">
          <p>預計完工已改到 {formatPlanDay(saved.toOn)}，記進工期調整紀錄了。要不要跟業主說明一下？</p>
          <FinishChangeNotice caseData={caseData} change={saved} />
        </div>
      ) : (
        finishAtRisk &&
        caseData.finishOn &&
        (adjusting ? (
          <FinishAdjustForm
            caseData={caseData}
            assignments={assignments ?? []}
            onCancel={() => setAdjusting(false)}
            onSaved={(change) => {
              setSaved(change)
              setAdjusting(false)
              onChanged?.()
            }}
          />
        ) : (
          <>
            <button type="button" className="button button--secondary button--small" onClick={() => setAdjusting(true)}>
              調整完工日
            </button>
            <p className="hint">業主連結會顯示排程晚於完工日。</p>
          </>
        ))
      )}
    </section>
  )
}

type AdjustField = 'finishOn' | 'reason'

function FinishAdjustForm({ caseData, assignments, onCancel, onSaved }: { caseData: Case; assignments: CaseCrewAssignment[]; onCancel: () => void; onSaved: (change: FinishChange) => void }) {
  const suggestion = suggestedFinishOn(assignments, caseData.finishOn)
  const [finishOn, setFinishOn] = useState(suggestion || caseData.finishOn)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const fields = useFieldError<AdjustField>()

  async function store(): Promise<boolean> {
    if (!finishOn) {
      fields.fail('finishOn', '請選新的完工日')
      return false
    }
    if (finishOn === caseData.finishOn) {
      fields.fail('finishOn', '和原本的完工日一樣，請選新的日期')
      return false
    }
    if (!reason.trim()) {
      fields.fail('reason', '請寫調整原因，會記進工期調整紀錄')
      return false
    }
    setBusy(true)
    setError('')
    try {
      await casesApi.updateCase(caseData.id, { ...caseData, finishOn }, reason.trim())
      const changes = await casePageApi.listFinishChanges(caseData.id).catch(() => [])
      onSaved(latestFinishChange(changes) ?? { id: 0, caseId: caseData.id, fromOn: caseData.finishOn, toOn: finishOn, reason: reason.trim(), changedAt: '' })
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    } finally {
      setBusy(false)
    }
  }

  const { form, submit } = useKeepTyping({ value: [finishOn, reason], what: '新的完工日', save: store })

  return (
    <form ref={form} className="stack" aria-label="調整完工日" onSubmit={submit} noValidate>
      <label className="field">
        <span>新的完工日</span>
        <input
          className="input"
          type="date"
          min={caseData.startOn || undefined}
          value={finishOn}
          {...fields.control('finishOn')}
          onChange={(event) => {
            setFinishOn(event.target.value)
            fields.clear('finishOn')
          }}
        />
        <ErrorText id={fields.errorId('finishOn')} message={fields.message('finishOn')} />
        <span className="hint">
          原本 {formatPlanDay(caseData.finishOn)}
          {suggestion && finishOn === suggestion ? `，已帶入最後一組工班結束日 ${formatDay(suggestion)}，可以修改` : ''}。
        </span>
      </label>
      <label className="field">
        <span>
          調整原因（必填）
          <SeenBy who="client" />
        </span>
        <textarea
          className="input"
          rows={2}
          maxLength={500}
          value={reason}
          placeholder="例：磁磚缺貨晚到，泥作多 5 個工作天"
          {...fields.control('reason')}
          onChange={(event) => {
            setReason(event.target.value)
            fields.clear('reason')
          }}
        />
        <ErrorText id={fields.errorId('reason')} message={fields.message('reason')} />
      </label>
      <ErrorText message={error} />
      <div className="button-row">
        <button type="submit" className="button button--primary" disabled={busy}>
          儲存完工日
        </button>
        <button type="button" className="button button--quiet" disabled={busy} onClick={onCancel}>
          取消
        </button>
      </div>
    </form>
  )
}

function DelayRiskRow({ caseData, risk }: { caseData: Case; risk: DelayRisk }) {
  const [token, setToken] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function createLink(assignmentId: number) {
    setBusy(true)
    try {
      const link = await casePageApi.crewAssignmentLink(assignmentId)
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
    <li className="stack">
      <span>{delayRiskText(risk)}</span>
      {assignmentId !== undefined && (
        <div className="button-row">
          {risk.kind === 'unreported' && !token && (
            <button type="button" className="button button--primary button--small" disabled={busy} onClick={() => void createLink(assignmentId)}>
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
        <ShareActions reveal token={token} title="提醒師傅回報完工" previewLabel="預覽師傅畫面" message={crewDoneReminder(caseData.name, risk, shareUrl(token))} />
      )}
    </li>
  )
}

export default CaseDelayRisks
