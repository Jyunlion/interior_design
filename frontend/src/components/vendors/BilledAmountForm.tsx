import { useRef, useState } from 'react'
import type { VendorLine } from '../../api/types.ts'
import { formatMoney, parseMoney } from '../../lib/format.ts'
import { useUnsavedEdit } from '../../lib/unsavedEdits.ts'
import { useFieldError } from '../../lib/useFieldError.ts'
import { lineName } from '../../lib/vendorCheck.ts'
import ErrorText from '../ErrorText.tsx'
import MoneyField from '../MoneyField.tsx'
import MoneyReading from '../MoneyReading.tsx'

type Props = { line: VendorLine; onNote: (vendorAmount: number) => void; onCancel: () => void }

function BilledAmountForm({ line, onNote, onCancel }: Props) {
  const [amount, setAmount] = useState(line.vendorAmount === null ? '' : String(line.vendorAmount))
  const fields = useFieldError<'amount'>()
  const { ref, ...control } = fields.control('amount')
  const form = useRef<HTMLFormElement>(null)
  const save = useUnsavedEdit({
    dirty: amount !== (line.vendorAmount === null ? '' : String(line.vendorAmount)),
    element: form,
    what: `「${lineName(line)}」帳單寫的金額`,
    save: async () => {
      const billed = parseMoney(amount)
      if (billed === null || billed <= 0) {
        fields.fail('amount', '請填帳單上這筆的金額')
        return false
      }
      onNote(billed)
      return true
    },
  })
  return (
    <form
      ref={form}
      className="vendor-line__form"
      aria-label={`帳單寫的金額：${lineName(line)}`}
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
    >
      <MoneyField label="帳單寫多少（NT$）" value={amount} inputRef={ref} {...control} onChange={setAmount} placeholder={String(line.amount)}>
        <ErrorText id={fields.errorId('amount')} message={fields.message('amount')} />
      </MoneyField>
      <MoneyReading text={amount} explained />
      <button type="button" className="chip-link" onClick={() => onNote(line.amount * 2)}>
        列了兩次，共 {formatMoney(line.amount * 2)}
      </button>
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary button--small" onClick={onCancel}>
          取消
        </button>
        <button type="submit" className="button button--primary button--small">
          記下差額
        </button>
      </div>
    </form>
  )
}

export default BilledAmountForm
