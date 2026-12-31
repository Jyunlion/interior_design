import { Suspense, useEffect, useState } from 'react'
import { api } from '../../api/client.ts'
import type { Case, CaseClientTodo } from '../../api/types.ts'
import { waitingClientAnchor } from '../../lib/attention.ts'
import { clientTodoAlerts } from '../../lib/caseAlertSources.ts'
import type { ReportCaseAlerts } from '../../lib/caseAlerts.ts'
import { lazyPage } from '../../lib/lazyPage.ts'
import { useFreshLoad } from '../../lib/useFreshLoad.ts'
import ErrorText from '../ErrorText.tsx'
import { errorMessage } from '../../api/request.ts'

const WaitingOnClientList = lazyPage(() => import('./WaitingOnClientList.tsx'))

function isBlockedQuote({ summary }: Case, todo: CaseClientTodo): boolean {
  return todo.kind === 'quote' && Boolean(summary?.outdatedCreditQuotes?.includes(todo.targetId))
}

type Props = { caseData: Case; open?: boolean; onChanged?: () => void; onAlerts?: ReportCaseAlerts }

function WaitingOnClient({ caseData, open = true, onChanged, onAlerts }: Props) {
  const [todos, setTodos] = useState<CaseClientTodo[]>([])
  const [error, setError] = useState('')

  const { changed } = useFreshLoad(
    caseData,
    () => api.clientTodos(caseData.id),
    (loaded) => {
      setTodos(loaded)
      setError('')
    },
    (failure) => setError(errorMessage(failure)),
  )

  function todoChanged(todo: CaseClientTodo, change: Partial<CaseClientTodo>) {
    setTodos((current) => current.map((listed) => (listed.kind === todo.kind && listed.targetId === todo.targetId ? { ...listed, ...change } : listed)))
    changed()
    onChanged?.()
  }

  useEffect(() => onAlerts?.(waitingClientAnchor, clientTodoAlerts(todos.filter((todo) => !isBlockedQuote(caseData, todo)))), [caseData, todos, onAlerts])

  if (error && (todos.length === 0 || !open)) {
    return <ErrorText message={error} />
  }
  if (todos.length === 0 || !open) {
    return null
  }
  return (
    <Suspense fallback={<p className="muted">載入中…</p>}>
      <WaitingOnClientList caseData={caseData} todos={todos} cannotSign={(todo) => isBlockedQuote(caseData, todo)} error={error} onError={setError} onTodoChanged={todoChanged} />
    </Suspense>
  )
}

export default WaitingOnClient
