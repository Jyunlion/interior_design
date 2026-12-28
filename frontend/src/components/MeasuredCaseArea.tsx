import { useState } from 'react'
import type { Case } from '../api/types.ts'
import { formatTenths } from '../lib/measurements.ts'
import ErrorText from './ErrorText.tsx'
import { casesApi } from '../api/cases.ts'
import { errorMessage } from '../api/request.ts'

type Props = {
  caseData: Case
  totalTenths: number
  count: number
  onUpdated: (updated: Case) => void
}

function MeasuredCaseArea({ caseData, totalTenths, count, onUpdated }: Props) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const measured = totalTenths / 10
  const current = caseData.areaPing
  const canApply = totalTenths > 0 && current !== measured

  async function apply() {
    setConfirming(false)
    setBusy(true)
    setError('')
    try {
      const updated = await casesApi.updateCase(caseData.id, { ...caseData, areaPing: measured })
      onUpdated(updated)
      setStatus(`已將案件坪數設為 ${formatTenths(totalTenths)} 坪`)
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="stack">
      <div className="card row measure-total">
        <span className="group__main">
          <strong>
            {count} 個空間，共 {formatTenths(totalTenths)} 坪
          </strong>
          <span className="muted">案件坪數：{current > 0 ? `${current} 坪` : '還沒填'}</span>
        </span>
        {canApply && (
          <button
            type="button"
            className="button button--secondary button--small"
            disabled={busy || confirming}
            onClick={() => (current > 0 ? setConfirming(true) : void apply())}
          >
            設為案件坪數
          </button>
        )}
      </div>
      {confirming && (
        <div className="notice notice--warning" role="alertdialog" aria-label="更新案件坪數">
          <p>
            案件坪數會從 {current} 坪改成丈量合計 {formatTenths(totalTenths)} 坪。
          </p>
          <div className="button-row button-row--split">
            <button type="button" className="button button--secondary button--small" onClick={() => setConfirming(false)}>
              不改
            </button>
            <button type="button" className="button button--primary button--small" onClick={() => void apply()}>
              確定更新
            </button>
          </div>
        </div>
      )}
      {status && (
        <p className="hint" role="status">
          {status}
        </p>
      )}
      <ErrorText message={error} />
    </div>
  )
}

export default MeasuredCaseArea
