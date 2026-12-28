import { useRef, useState, type FormEvent } from 'react'
import { errorMessage } from '../../api/request.ts'
import { yearGoalApi } from '../../api/yearGoal.ts'
import type { YearGoal } from '../../api/types.ts'
import { moneyExample, parseMoney } from '../../lib/format.ts'
import { useUnsavedEdit } from '../../lib/unsavedEdits.ts'
import ErrorText from '../ErrorText.tsx'
import MoneyField from '../MoneyField.tsx'
import MoneyReading from '../MoneyReading.tsx'

type Props = { goal: number; onSaved: (year: YearGoal) => void; onCancel?: () => void }

function GoalForm({ goal, onSaved, onCancel }: Props) {
  const form = useRef<HTMLFormElement>(null)
  const before = goal > 0 ? String(goal) : ''
  const [text, setText] = useState(before)
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState('')

  async function store(amount: number): Promise<boolean> {
    setSaving(true)
    setProblem('')
    try {
      onSaved(await yearGoalApi.save({ amount }))
      return true
    } catch (failure) {
      setProblem(errorMessage(failure))
      return false
    } finally {
      setSaving(false)
    }
  }

  async function save(): Promise<boolean> {
    const amount = parseMoney(text)
    if (amount === null || amount <= 0) {
      setProblem(moneyExample)
      return false
    }
    return store(amount)
  }

  useUnsavedEdit({ dirty: text.trim() !== before, what: '今年想留下多少', save, element: form })

  function submit(event: FormEvent) {
    event.preventDefault()
    void save()
  }

  return (
    <form ref={form} className="year-goal-form" onSubmit={submit} noValidate>
      <MoneyField label="今年想留下多少" value={text} onChange={setText} autoFocus={onCancel !== undefined}>
        <span className="hint">扣掉房租、薪水這些工作室開銷後，留給自己的。只有你看得到。</span>
      </MoneyField>
      <MoneyReading text={text} explained={problem !== ''} />
      <ErrorText message={problem} />
      <div className="year-goal-form__actions">
        <button className="button button--primary" type="submit" disabled={saving}>
          {saving ? '儲存中…' : '儲存'}
        </button>
        {onCancel && (
          <button className="button button--secondary" type="button" onClick={onCancel}>
            取消
          </button>
        )}
        {goal > 0 && (
          <button className="button button--quiet" type="button" disabled={saving} onClick={() => void store(0)}>
            不設目標
          </button>
        )}
      </div>
    </form>
  )
}

export default GoalForm
