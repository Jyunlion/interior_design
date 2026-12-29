import { useId, useRef, useState, type FormEvent } from 'react'
import { errorMessage } from '../../api/request.ts'
import { yearGoalApi } from '../../api/yearGoal.ts'
import type { YearGoal } from '../../api/types.ts'
import { moneyExample, parseMoney } from '../../lib/format.ts'
import { useUnsavedEdit } from '../../lib/unsavedEdits.ts'
import ErrorText from '../ErrorText.tsx'
import MoneyInput from '../MoneyInput.tsx'
import MoneyReading from '../MoneyReading.tsx'
import SeenBy from '../SeenBy.tsx'
import YearPicture from './YearPicture.tsx'

const goalChoices = [60, 80, 100, 150, 200].map((wan) => ({ text: `${wan}萬`, label: `${wan} 萬`, amount: wan * 10_000 }))

type Props = { year: YearGoal; onSaved: (year: YearGoal) => void; onCancel?: () => void }

function GoalForm({ year, onSaved, onCancel }: Props) {
  const { goal } = year
  const field = useId()
  const form = useRef<HTMLFormElement>(null)
  const before = goal > 0 ? String(goal) : ''
  const [text, setText] = useState(before)
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState('')

  const typed = Math.max(0, parseMoney(text) ?? 0)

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
    <form ref={form} className={`year-goal-form${goal === 0 ? ' year-goal-form--first' : ''}`} onSubmit={submit} noValidate>
      <h2 className="year-goal-form__ask">
        <label htmlFor={field}>今年想留下多少</label>
      </h2>
      {goal === 0 && <YearPicture year={{ ...year, goal: typed }} inviting />}
      <div className="year-goal-form__choices" role="group" aria-label="常用目標">
        {goalChoices.map((choice) => (
          <button key={choice.amount} type="button" className={`chip-link${typed === choice.amount ? ' chip-link--active' : ''}`} aria-pressed={typed === choice.amount} onClick={() => setText(choice.text)}>
            {choice.label}
          </button>
        ))}
      </div>
      <MoneyInput id={field} value={text} onChange={setText} autoFocus={onCancel !== undefined} aria-describedby={`${field}-means`} />
      <p className="hint year-goal-form__means" id={`${field}-means`}>
        扣掉房租、薪水這些工作室開銷後，留給自己的。
        <SeenBy who="me" />
      </p>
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
