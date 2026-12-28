import { useState } from 'react'
import type { DesignDateChange } from '../../api/types.ts'
import { designDateChangeText } from '../../lib/designSchedule.ts'
import { todayInTaipei } from '../../lib/format.ts'
import ErrorText from '../ErrorText.tsx'
import type { UpdateProps } from './updateProps.ts'
import { shareApi } from '../../api/share.ts'
import { ApiError, errorMessage } from '../../api/request.ts'
import { formatDay } from '../../lib/dateText.ts'

type Props = UpdateProps & { changes: DesignDateChange[]; onSent: (text: string) => void }

function DesignDateChanges({ token, changes, onUpdated, onSent }: Props) {
  const today = todayInTaipei()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function acknowledge() {
    setBusy(true)
    try {
      const view = await shareApi.acknowledgeDesignDates(token, changes.map(({ stepId, dueOn }) => ({ stepId, dueOn })))
      setError('')
      onSent('已告訴設計師您知道了，謝謝。')
      onUpdated(view)
    } catch (failure) {
      setError(errorMessage(failure))
      if (failure instanceof ApiError && failure.status === 409) {
        const latest = await shareApi.getShare(token).catch(() => null)
        if (latest?.kind === 'progress') {
          onUpdated(latest)
        }
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="group__item design-changes" aria-label="日期有調整">
      <strong className="group__title">日期有調整</strong>
      <ul>
        {changes.map((change) => (
          <li key={change.stepId}>
            {change.dueOn < today ? (
              designDateChangeText(change, today)
            ) : (
              <>
                {change.name}：<span className="no-break">{formatDay(change.from)}</span>改到 <span className="no-break">{formatDay(change.dueOn)}</span>
              </>
            )}
          </li>
        ))}
      </ul>
      <ErrorText message={error} />
      <button type="button" className="button button--primary button--small" disabled={busy} onClick={() => void acknowledge()}>
        知道了
      </button>
    </section>
  )
}

export default DesignDateChanges
