import { useState } from 'react'
import type { PunchItemInput } from '../../api/types.ts'
import type { ExpenseDraft } from '../../lib/expenseDraft.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { store } from '../../lib/localDrafts.ts'
import { describeDraft } from '../../lib/quickContent.ts'
import { lastCaseKey } from '../../lib/quickDraftKeys.ts'
import type { QuickDraft } from '../../lib/quickDrafts.ts'
import type { QuickNote } from '../../lib/quickLog.ts'
import { canSendLater } from '../../lib/quickSend.ts'
import { useQuickDraft, type QuickPhase } from '../../lib/useQuickDraft.ts'
import { TodoForm, type TodoDraft } from '../case/CaseTodos.tsx'
import PunchForm from '../case/PunchForm.tsx'
import ErrorText from '../ErrorText.tsx'
import QuickExpense from './QuickExpense.tsx'
import QuickLogForm from './QuickLogForm.tsx'

export type QuickRecord = { caseName: string; detail: string; to: string | null }

type Props = {
  draft: QuickDraft
  files: File[]
  target: { id: number; name: string }
  onSaved: (record: QuickRecord) => void
}

const waitingLabels: Record<Exclude<QuickPhase, 'editing'>, string> = {
  photos: '照片傳好就自動儲存',
  offline: '連上網路就自動儲存',
  saving: '儲存中…',
}

function QuickStep({ draft, files, target, onSaved }: Props) {
  const { keptAs, phase, save } = useQuickDraft(draft, target, files)
  const [error, setError] = useState('')
  const today = todayInTaipei()
  const submitLabel = phase === 'editing' ? `存到 ${target.name}` : waitingLabels[phase]

  async function submit(): Promise<boolean> {
    setError('')
    const outcome = await save()
    if (!outcome) {
      return false
    }
    if ('refused' in outcome) {
      setError(`還沒存進去：${outcome.refused}。內容留在這支手機，關掉也不會不見。`)
      return false
    }
    store(lastCaseKey, { id: target.id })
    onSaved('saved' in outcome ? outcome.saved : { caseName: target.name, detail: describeDraft(outcome.queued, today), to: null })
    return true
  }

  return (
    <>
      {draft.kind === 'log' && <QuickLogForm target={target} day={draft.day} today={today} kept={keptAs<QuickNote>()} submitLabel={submitLabel} onSubmit={submit} />}
      {draft.kind === 'expense' && <QuickExpense target={target} day={today} kept={keptAs<ExpenseDraft>()} submitLabel={submitLabel} onSubmit={submit} />}
      {draft.kind === 'todo' && <TodoForm today={today} kept={keptAs<TodoDraft>()} submitLabel={submitLabel} onSubmit={submit} />}
      {draft.kind === 'punch' && <PunchForm caseId={target.id} kept={keptAs<PunchItemInput>()} submitLabel={submitLabel} onSubmit={submit} />}
      {phase === 'offline' && <p className="hint">{canSendLater() ? '這支手機存不下，存好前請不要關掉' : '關掉的話，之後要自己按「繼續」再存'}</p>}
      <ErrorText message={error} reveal />
    </>
  )
}

export default QuickStep
