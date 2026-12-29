import { useState } from 'react'
import { useNavigate } from 'react-router'
import { api } from '../api/client.ts'
import type { Case, CaseClientTodo } from '../api/types.ts'
import { waitingClientAnchor } from '../lib/attention.ts'
import { recordTodoReminder, remindersDue, todoReminderMessage } from '../lib/clientTodoReminders.ts'
import { todayInTaipei } from '../lib/format.ts'
import { lineShareUrl } from '../lib/share.ts'
import ErrorText from './ErrorText.tsx'
import { errorMessage } from '../api/request.ts'

type Props = { caseData: Case; onReminded: (caseId: number) => void }

function CaseRemindButton({ caseData, onReminded }: Props) {
  const [ready, setReady] = useState<CaseClientTodo | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const navigate = useNavigate()

  async function prepare() {
    setLoading(true)
    try {
      const due = remindersDue(await api.clientTodos(caseData.id), todayInTaipei())
      if (due.length === 1) {
        setReady(due[0])
        setError('')
      } else {
        navigate(`/cases/${caseData.id}#${waitingClientAnchor}`)
      }
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setLoading(false)
    }
  }

  async function record(todo: CaseClientTodo) {
    try {
      await recordTodoReminder(caseData.id, todo)
      onReminded(caseData.id)
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  return (
    <div className="case-card__remind">
      {ready ? (
        <a
          className="button button--line button--small"
          href={lineShareUrl(todoReminderMessage(caseData, ready))}
          target="_blank"
          rel="noreferrer"
          onClick={() => void record(ready)}
        >
          準備好了，傳 LINE 提醒業主
        </a>
      ) : (
        <button type="button" className="button button--primary button--small" disabled={loading} onClick={() => void prepare()} aria-label={`LINE 提醒業主：${caseData.name}`}>
          LINE 提醒業主
        </button>
      )}
      <ErrorText message={error} />
    </div>
  )
}

export default CaseRemindButton
