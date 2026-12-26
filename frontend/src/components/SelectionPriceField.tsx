import { useId } from 'react'
import { needsAmount, priceChoices, untaxedNote, type PriceForm } from '../lib/selectionPrice.ts'
import type { useFieldError } from '../lib/useFieldError.ts'
import ErrorText from './ErrorText.tsx'
import MoneyReading from './MoneyReading.tsx'

type Props = {
  value: PriceForm
  taxRate: number
  signed: boolean
  field: ReturnType<typeof useFieldError<'amount'>>
  onChange: (value: PriceForm) => void
}

function SelectionPriceField({ value, taxRate, signed, field, onChange }: Props) {
  const labelId = useId()

  function change(next: PriceForm) {
    field.clear('amount')
    onChange(next)
  }

  return (
    <div className="field">
      <span id={labelId}>和報價差多少（業主看得到）</span>
      <div className="chip-row" role="group" aria-labelledby={labelId}>
        {priceChoices.map(({ key, label }) => (
          <button
            key={key}
            type="button"
            className={`chip-link${value.choice === key ? ' chip-link--active' : ''}`}
            aria-pressed={value.choice === key}
            onClick={() => change({ ...value, choice: key })}
          >
            {label}
          </button>
        ))}
      </div>
      {needsAmount(value.choice) && (
        <>
          <input
            className="input"
            inputMode="numeric"
            aria-label={`${value.choice === 'extra' ? '加' : '減'}多少（NT$）`}
            placeholder={`${value.choice === 'extra' ? '加' : '減'}多少，例：12000`}
            value={value.amount}
            onChange={(e) => change({ ...value, amount: e.target.value })}
            {...field.control('amount')}
          />
          <ErrorText message={field.message('amount')} id={field.errorId('amount')} />
          <MoneyReading text={value.amount} explained={field.message('amount') !== ''} />
          <p className="hint">填這一項的總差額{untaxedNote(taxRate)}。業主簽了{signed ? '變更單' : '報價'}才算數。</p>
        </>
      )}
    </div>
  )
}

export default SelectionPriceField
