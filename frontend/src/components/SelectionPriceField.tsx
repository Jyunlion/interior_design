import { useId } from 'react'
import { needsAmount, ownPriceChoices, ownPriceForm, priceChoices, untaxedNote, type PriceForm } from '../lib/selectionPrice.ts'
import type { useFieldError } from '../lib/useFieldError.ts'
import ErrorText from './ErrorText.tsx'
import MoneyReading from './MoneyReading.tsx'
import SeenBy from './SeenBy.tsx'

type Props = {
  value: PriceForm
  clientBuys?: boolean
  taxRate: number
  signed: boolean
  field: ReturnType<typeof useFieldError<'amount'>>
  onChange: (value: PriceForm) => void
}

function SelectionPriceField({ value: filled, clientBuys = false, taxRate, signed, field, onChange }: Props) {
  const value = clientBuys ? ownPriceForm(filled) : filled
  const amountLabel = clientBuys ? '大約多少' : `${value.choice === 'extra' ? '加' : '減'}多少`
  const labelId = useId()

  function change(next: PriceForm) {
    field.clear('amount')
    onChange(next)
  }

  return (
    <div className="field">
      <span id={labelId}>
        {clientBuys ? '業主自己買，大約多少錢' : '和報價差多少'}
        <SeenBy who="client" />
      </span>
      <div className="chip-row" role="group" aria-labelledby={labelId}>
        {(clientBuys ? ownPriceChoices : priceChoices).map(({ key, label }) => (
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
            aria-label={`${amountLabel}（NT$）`}
            placeholder={`${amountLabel}，例：12000`}
            value={value.amount}
            onChange={(e) => change({ ...value, amount: e.target.value })}
            {...field.control('amount')}
          />
          <ErrorText message={field.message('amount')} id={field.errorId('amount')} />
          <MoneyReading text={value.amount} explained={field.message('amount') !== ''} />
          <p className="hint">{clientBuys ? '業主自己付給店家，不算進報價。' : `填這一項的總差額${untaxedNote(taxRate)}。業主簽了${signed ? '變更單' : '報價'}才算數。`}</p>
        </>
      )}
    </div>
  )
}

export default SelectionPriceField
