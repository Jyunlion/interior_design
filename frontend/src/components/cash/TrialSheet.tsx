import { useState, type FormEvent } from 'react'
import { bareAmount } from '../../lib/cashBalance.ts'
import { changeOf, quickDays, quickMoves, trialDay, type TrialChange, type TrialEntry } from '../../lib/cashTrial.ts'
import { parseMoney } from '../../lib/format.ts'
import { useDialogKeys } from '../../lib/useDialogKeys.ts'
import { useFieldError } from '../../lib/useFieldError.ts'
import ErrorText from '../ErrorText.tsx'
import MoneyField from '../MoneyField.tsx'
import MoneyReading from '../MoneyReading.tsx'

type Props = { entry: TrialEntry | null; startOn: string; today: string; until: string; onApply: (change: TrialChange) => void; onClose: () => void }

const directions = [
  { key: 'in', label: '收入' },
  { key: 'out', label: '支出' },
] as const

function baseText({ baseOn, baseAmount, item }: TrialEntry, until: string): string {
  const verb = item.direction === 'in' ? '收' : '付'
  return `原本${baseOn === null ? '沒有日期，' : ` ${trialDay(baseOn, until)} `}${verb} ${bareAmount(baseAmount)}`
}

function TrialSheet({ entry, startOn, today, until, onApply, onClose }: Props) {
  const existing = entry !== null && entry.source !== 'added' ? entry : null
  const [direction, setDirection] = useState<'in' | 'out'>(entry?.item.direction ?? 'in')
  const [name, setName] = useState(entry?.item.label ?? '')
  const [amount, setAmount] = useState(entry ? bareAmount(entry.amount) : '')
  const [on, setOn] = useState(startOn)
  const invalid = useFieldError<'amount' | 'on'>()
  const sheet = useDialogKeys<HTMLDivElement>({ Escape: onClose })
  const title = existing?.title ?? (entry ? '改這筆' : '加一筆試算')
  const amountControl = invalid.control('amount')

  function apply(day: string | null) {
    const value = parseMoney(amount)
    if (value === null || value <= 0) {
      invalid.fail('amount', '請填整數金額，例如 300,000 或 30 萬')
      return
    }
    if (day !== null && day < today) {
      invalid.fail('on', day === '' ? '請選日期' : '請選今天或以後的日期')
      return
    }
    const label = name.trim() || (direction === 'in' ? '多一筆收入' : '多一筆支出')
    onApply(existing ? changeOf(existing, day, value) : { key: entry?.key ?? `added/${Date.now()}`, on: day, amount: value, added: { direction, label } })
    onClose()
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    apply(on)
  }

  return (
    <>
      <button type="button" className="sheet-backdrop" aria-label={`關閉${title}`} onClick={onClose} />
      <div ref={sheet} className="sheet sheet--short trial-sheet" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
        <div className="sheet__header sheet__header--title">
          <h2 className="sheet__title">{title}</h2>
          <button type="button" className="button button--secondary" onClick={onClose}>
            關閉
          </button>
        </div>
        {existing && (
          <>
            <p className="muted">{baseText(existing, until)}</p>
            <div className="trial-sheet__moves" role="group" aria-label="改日期">
              {quickMoves(existing, today).map((move) => (
                <button key={move.label} type="button" className="button button--secondary" onClick={() => apply(move.on)}>
                  <span>{move.label}</span>
                  {move.on && <span className="muted">{trialDay(move.on, until)}</span>}
                </button>
              ))}
            </div>
          </>
        )}
        <form className="trial-sheet__form" noValidate onSubmit={submit}>
          {!existing && (
            <>
              <div className="segmented segmented--4" role="group" aria-label="收入或支出">
                {directions.map(({ key, label }) => (
                  <button key={key} type="button" className={`segmented__option${direction === key ? ' segmented__option--active' : ''}`} aria-pressed={direction === key} onClick={() => setDirection(key)}>
                    {label}
                  </button>
                ))}
              </div>
              <label className="field">
                <span>名稱（選填）</span>
                <input className="input" maxLength={40} value={name} placeholder={direction === 'in' ? '新案簽約款' : '材料訂金'} onChange={(event) => setName(event.target.value)} />
              </label>
            </>
          )}
          <MoneyField
            label="金額（NT$）"
            value={amount}
            onChange={(text) => {
              setAmount(text)
              invalid.clear('amount')
            }}
            inputRef={amountControl.ref}
            aria-invalid={amountControl['aria-invalid']}
            aria-describedby={amountControl['aria-describedby']}
          >
            <MoneyReading text={amount} explained={invalid.message('amount') !== ''} />
            <ErrorText id={invalid.errorId('amount')} message={invalid.message('amount')} />
          </MoneyField>
          <label className="field">
            <span>日期</span>
            <input
              {...invalid.control('on')}
              className="input"
              type="date"
              min={today}
              value={on}
              onChange={(event) => {
                setOn(event.target.value)
                invalid.clear('on')
              }}
            />
          </label>
          <ErrorText id={invalid.errorId('on')} message={invalid.message('on')} />
          {!existing && (
            <div className="chip-row">
              {quickDays(today).map((day) => (
                <button key={day.label} type="button" className={`chip-link${on === day.on ? ' chip-link--active' : ''}`} aria-pressed={on === day.on} onClick={() => setOn(day.on)}>
                  {day.label}
                </button>
              ))}
            </div>
          )}
          <button type="submit" className="button button--primary button--block">
            {entry ? '套用' : '加進試算'}
          </button>
        </form>
      </div>
    </>
  )
}

export default TrialSheet
