import { type ReactNode, useRef, useState } from 'react'
import type { Case, CaseClientTodo } from '../api/types.ts'
import { recordTodoReminder, todoReminderMessage } from '../lib/clientTodoReminders.ts'
import { combinedReminderMessage } from '../lib/combinedReminder.ts'
import { todayInTaipei } from '../lib/format.ts'
import { shareUrl } from '../lib/share.ts'
import ErrorText from './ErrorText.tsx'
import LineShareLink from './LineShareLink.tsx'
import ShareActions from './ShareActions.tsx'
import { casePageApi } from '../api/casePage.ts'
import { errorMessage } from '../api/request.ts'

type Options = { caseData: Case; list: CaseClientTodo[]; unit: string; label?: string; onReminded: () => void; className?: string }

type Prepared = { token: string; todos: CaseClientTodo[] }

export function useCombinedReminder({ caseData, list, unit, label = `LINE 一次提醒 ${list.length} ${unit}`, onReminded, className = '' }: Options): { button: ReactNode; panel: ReactNode } {
  const [prepared, setPrepared] = useState<Prepared | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const recorded = useRef<Prepared | null>(null)

  async function attempt(work: () => Promise<void>) {
    try {
      await work()
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  function record(todos: CaseClientTodo[]) {
    void attempt(async () => {
      await Promise.all(todos.map((todo) => recordTodoReminder(caseData.id, todo)))
      onReminded()
    })
  }

  async function prepare() {
    setBusy(true)
    await attempt(async () => setPrepared({ token: (await casePageApi.progressLink(caseData.id)).token, todos: list }))
    setBusy(false)
  }

  function recordOnce() {
    if (prepared && recorded.current !== prepared) {
      recorded.current = prepared
      record(prepared.todos)
    }
  }

  const style = (tone: string) => `button ${tone}${className && ` ${className}`}`
  const [only] = list
  const button =
    prepared || list.length === 0 ? null : list.length === 1 ? (
      <LineShareLink className={style('button--line')} message={todoReminderMessage(caseData, only)} onShared={() => record([only])}>
        LINE 提醒業主
      </LineShareLink>
    ) : (
      <button type="button" className={style('button--primary')} disabled={busy} onClick={() => void prepare()}>
        {label}
      </button>
    )

  return {
    button,
    panel: (
      <>
        <ErrorText message={error} />
        {prepared && (
          <ShareActions
            reveal
            link={shareUrl(prepared.token)}
            title={`一則訊息提醒業主 ${prepared.todos.length} ${unit}`}
            message={combinedReminderMessage(caseData, prepared.todos, shareUrl(prepared.token), todayInTaipei())}
            onShared={recordOnce}
            onClose={() => setPrepared(null)}
          />
        )}
      </>
    ),
  }
}
