import { useState } from 'react'
import { api, errorMessage } from '../../api/client.ts'
import type { PunchItemInput } from '../../api/types.ts'
import { store } from '../../lib/localDrafts.ts'
import { lastCaseKey } from '../../lib/quickDraftKeys.ts'
import { dropQuickDraft, type QuickDraft } from '../../lib/quickDrafts.ts'
import { addedToLog, logOfDay, newLog, type QuickNote } from '../../lib/quickLog.ts'
import { announceRecorded } from '../../lib/recorded.ts'
import { siteLogAnchor } from '../../lib/siteLogs.ts'
import { formatMoney } from '../../lib/format.ts'
import { caseTodosAnchor } from '../../lib/todos.ts'
import { useQuickDraft } from '../../lib/useQuickDraft.ts'
import { TodoForm, type TodoDraft } from '../case/CaseTodos.tsx'
import type { ExpenseDraft } from '../case/ExpensesTab.tsx'
import { PunchForm } from '../case/PunchTab.tsx'
import ErrorText from '../ErrorText.tsx'
import QuickExpense from './QuickExpense.tsx'
import QuickLogForm from './QuickLogForm.tsx'

export type QuickRecord = { caseName: string; detail: string; to: string }

type Props = {
  draft: QuickDraft
  files: File[]
  target: { id: number; name: string }
  today: string
  onSaved: (record: QuickRecord) => void
}

type Saved = Omit<QuickRecord, 'caseName'>

function QuickStep({ draft, files, target, today, onSaved }: Props) {
  const { keptAs, photosFor, finish } = useQuickDraft(draft, target, files)
  const [error, setError] = useState('')
  const casePath = `/cases/${target.id}`
  const submitLabel = `存到 ${target.name}`

  async function save(action: () => Promise<Saved>): Promise<boolean> {
    setError('')
    try {
      const saved = await action()
      finish()
      void dropQuickDraft(draft.id)
      store(lastCaseKey, { id: target.id })
      announceRecorded(target.id)
      onSaved({ ...saved, caseName: target.name })
      return true
    } catch (failure) {
      setError(`還沒存進去：${errorMessage(failure)}。內容留在這支手機，關掉也不會不見。`)
      return false
    }
  }

  async function saveLog(note: QuickNote): Promise<Saved> {
    const photoIds = await photosFor(target.id, note.photoIds)
    const existing = logOfDay(await api.listSiteLogs(target.id), draft.day)
    const complete = { ...note, photoIds }
    const log = existing ? await api.updateSiteLog(existing.id, addedToLog(existing, complete)) : await api.createSiteLog(target.id, newLog(draft.day, complete))
    const photos = photoIds.length > 0 ? `，${photoIds.length} 張照片` : ''
    return { detail: existing ? `加進${draft.day === today ? '今天' : '那天'}已有的日誌${photos}` : `日誌${photos}`, to: `${casePath}?tab=logs#${siteLogAnchor(log.id)}` }
  }

  async function savePunch(input: PunchItemInput): Promise<Saved> {
    await api.createPunchItem(target.id, { ...input, photoIds: await photosFor(target.id, input.photoIds) })
    return { detail: `缺失：${input.description}`, to: `${casePath}?tab=punch` }
  }

  return (
    <>
      {draft.kind === 'log' && <QuickLogForm target={target} day={draft.day} today={today} kept={keptAs<QuickNote>()} onSubmit={(note) => save(() => saveLog(note))} />}
      {draft.kind === 'expense' && (
        <QuickExpense
          target={target}
          day={today}
          kept={keptAs<ExpenseDraft>()}
          onSubmit={(input) =>
            save(async () => {
              await api.createExpense(target.id, { ...input, photoIds: await photosFor(target.id, input.photoIds) })
              return { detail: `支出：${input.payee} ${formatMoney(input.amount)}`, to: `${casePath}?tab=expenses` }
            })
          }
        />
      )}
      {draft.kind === 'todo' && (
        <TodoForm
          today={today}
          kept={keptAs<TodoDraft>()}
          submitLabel={submitLabel}
          onSubmit={(title, dueOn, forClient) =>
            save(async () => {
              await api.createTodo(target.id, { title, dueOn, forClient })
              return { detail: `待辦：${title.trim()}`, to: `${casePath}#${caseTodosAnchor}` }
            })
          }
        />
      )}
      {draft.kind === 'punch' && <PunchForm caseId={target.id} kept={keptAs<PunchItemInput>()} submitLabel={submitLabel} onSubmit={(input) => save(() => savePunch(input))} />}
      <ErrorText message={error} reveal />
    </>
  )
}

export default QuickStep
