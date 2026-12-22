import { useState } from 'react'
import { api, ApiError, designStepsApi, errorMessage } from '../../api/client.ts'
import type { DesignDateChange } from '../../api/types.ts'
import { formatDay } from '../../lib/schedule.ts'
import ErrorText from '../ErrorText.tsx'
import type { UpdateProps } from './updateProps.ts'

type Props = UpdateProps & { changes: DesignDateChange[] }

function DesignDateChanges({ token, changes, onUpdated }: Props) {
  const [busy, setBusy] = useState(false)
  const [told, setTold] = useState(false)
  const [error, setError] = useState('')

  async function acknowledge() {
    setBusy(true)
    try {
      onUpdated(await designStepsApi.acknowledgeDates(token, changes.map(({ stepId, dueOn }) => ({ stepId, dueOn }))))
      setTold(true)
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
      if (failure instanceof ApiError && failure.status === 409) {
        const latest = await api.getShare(token).catch(() => null)
        if (latest?.kind === 'progress') {
          onUpdated(latest)
        }
      }
    } finally {
      setBusy(false)
    }
  }

  if (changes.length === 0) {
    return told ? (
      <p className="notice" role="status">
        已告訴設計師您知道了，謝謝。
      </p>
    ) : null
  }
  return (
    <section className="notice notice--warning design-changes" aria-label="日期有調整">
      <strong>日期有調整</strong>
      <ul>
        {changes.map((change) => (
          <li key={change.stepId}>
            {change.name}：<span className="no-break">{formatDay(change.from)}</span>改到 <span className="no-break">{formatDay(change.dueOn)}</span>
          </li>
        ))}
      </ul>
      <ErrorText message={error} />
      <button type="button" className="button button--primary button--block" disabled={busy} onClick={() => void acknowledge()}>
        知道了
      </button>
    </section>
  )
}

export default DesignDateChanges
