import { useState, type FormEvent } from 'react'
import { inWanText } from '../../lib/budgetTape.ts'
import { formatMoney } from '../../lib/format.ts'
import { formatBudget, parseBudget, wanFromBudget } from '../../lib/intakeBudget.ts'
import ErrorText from '../ErrorText.tsx'
import BudgetTape from './BudgetTape.tsx'

type Props = { target: number; original: number; now: number; taxed: boolean; note: string; onTarget: (target: number) => void }

function gapWords(now: number, target: number): [string, number] {
  return now > target ? ['超出', now - target] : now === target ? ['', 0] : ['放得下，還剩', target - now]
}

function TrialCard({ target, original, now, taxed, note, onTarget }: Props) {
  const [typing, setTyping] = useState<string | null>(null)
  const [error, setError] = useState('')
  const asking = target <= 0 || typing !== null
  const text = typing ?? ''
  const [words, amount] = gapWords(now, target)

  function submit(event: FormEvent) {
    event.preventDefault()
    const read = parseBudget(text)
    if (!read) {
      setError('請填業主說的總價，例如 120 或 1,200,000')
      return
    }
    setError('')
    setTyping(null)
    onTarget(read)
  }

  if (asking) {
    return (
      <form className="trial-card trial-card--asking" onSubmit={submit}>
        <label className="field">
          <span>業主說最多多少？{taxed && '（含稅總價）'}</span>
          <span className="trial-card__ask">
            <input
              className="input"
              inputMode="decimal"
              placeholder="例：120"
              autoFocus
              value={text}
              aria-invalid={error ? true : undefined}
              onChange={(event) => {
                setTyping(event.target.value)
                setError('')
              }}
            />
            <span aria-hidden="true">萬</span>
            <button type="submit" className="button button--primary">
              開始試算
            </button>
          </span>
        </label>
        {formatBudget(parseBudget(text) ?? 0) && <p className="hint">{formatBudget(parseBudget(text) ?? 0)}</p>}
        <ErrorText message={error} />
        {target > 0 && (
          <button type="button" className="button button--quiet button--small" onClick={() => setTyping(null)}>
            維持 {inWanText(target)} 萬
          </button>
        )}
      </form>
    )
  }

  return (
    <section className={now > target ? 'trial-card trial-card--over' : 'trial-card'} aria-label="離業主的預算還差多少">
      <p className="trial-card__top">
        <span>
          <strong>試算中</strong> <span className="muted">原本的報價不會動</span>
        </span>
        <button type="button" className="trial-card__target" aria-label={`最多 ${inWanText(target)} 萬，改業主說的總價`} onClick={() => setTyping(wanFromBudget(target))}>
          最多 {inWanText(target)} 萬<span aria-hidden="true">改</span>
        </button>
      </p>
      <p className="trial-card__gap" role="status">
        {words && <span>{words}</span>} <strong>{amount > 0 ? formatMoney(amount) : '剛剛好'}</strong>
      </p>
      <BudgetTape original={original} target={target} now={now} />
      {note && <p className="trial-card__note muted">{note}</p>}
    </section>
  )
}

export default TrialCard
