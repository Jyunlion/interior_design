import { useRef, useState } from 'react'
import type { VendorAsk, VendorStatement } from '../../api/types.ts'
import { monthDay } from '../../lib/dateText.ts'
import { formatAmount, parseMoney } from '../../lib/format.ts'
import { addDays } from '../../lib/schedule.ts'
import { differs, useUnsavedEdit } from '../../lib/unsavedEdits.ts'
import { useFieldError } from '../../lib/useFieldError.ts'
import { lineName, maybeSameLine, shiftMonth, usualTrade } from '../../lib/vendorCheck.ts'
import ChooseCaseSheet from '../ChooseCaseSheet.tsx'
import ErrorText from '../ErrorText.tsx'
import MoneyField from '../MoneyField.tsx'
import MoneyReading from '../MoneyReading.tsx'

export type FoundLine = VendorAsk & { trade: string }
type Props = { statement: VendorStatement; ask: VendorAsk | null; busy: boolean; onRecord: (caseId: number, line: FoundLine) => Promise<boolean>; onAsk: (ask: VendorAsk) => void; onCancel: () => void }

function lastDayOf({ month, today }: VendorStatement): string {
  const last = addDays(`${shiftMonth(month, 1)}-01`, -1)
  return last < today ? last : today
}

function MissingLineForm({ statement, ask, busy, onRecord, onAsk, onCancel }: Props) {
  const [what, setWhat] = useState(ask?.what ?? '')
  const [amount, setAmount] = useState(ask ? String(ask.amount) : '')
  const [on, setOn] = useState(ask?.on || lastDayOf(statement))
  const [dated, setDated] = useState(Boolean(ask?.on))
  const [trade, setTrade] = useState(() => usualTrade(statement))
  const [choosing, setChoosing] = useState(false)
  const fields = useFieldError<'amount' | 'on'>()
  const { ref, ...control } = fields.control('amount')
  const price = parseMoney(amount)
  const same = maybeSameLine(statement.lines, price)

  function filled(): FoundLine | null {
    if (price === null || price <= 0) {
      fields.fail('amount', '請填帳單上這筆的金額')
      return null
    }
    if (!on) {
      fields.fail('on', '請選日期')
      return null
    }
    return { what: what.trim(), amount: price, on, trade: trade.trim() }
  }

  function askVendor(): boolean {
    const line = filled()
    if (line) {
      onAsk({ what: line.what, amount: line.amount, on: dated ? line.on : '' })
    }
    return line !== null
  }

  const form = useRef<HTMLFormElement>(null)
  const typed = [what, amount, on, trade]
  const [opened] = useState(typed)
  const save = useUnsavedEdit({ dirty: differs(typed, opened), what: '帳單上的一筆', save: async () => askVendor(), element: form })

  return (
    <>
      <form
        ref={form}
        className="vendor-missing"
        aria-label="帳單上有、這裡沒有的一筆"
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          void save()
        }}
      >
        <label className="field">
          <span>帳單上寫什麼</span>
          <input className="input" maxLength={100} placeholder="例：填縫劑 3 包、運費" value={what} onChange={(event) => setWhat(event.target.value)} />
        </label>
        <div className="grid-2">
          <MoneyField
            label="金額（NT$）"
            value={amount}
            inputRef={ref}
            {...control}
            onChange={(text) => {
              fields.clear('amount')
              setAmount(text)
            }}
          >
            <ErrorText id={fields.errorId('amount')} message={fields.message('amount')} />
          </MoneyField>
          <label className="field">
            <span>日期</span>
            <input className="input" type="date" value={on} {...fields.control('on')} onChange={(event) => {
                setOn(event.target.value)
                setDated(true)
              }}
            />
            <ErrorText id={fields.errorId('on')} message={fields.message('on')} />
          </label>
        </div>
        <MoneyReading text={amount} explained />
        <label className="field">
          <span>工種（選填）</span>
          <input className="input" maxLength={30} value={trade} onChange={(event) => setTrade(event.target.value)} />
        </label>
        {same && (
          <p className="notice notice--warning" role="status">
            {monthDay(same.spentOn)} {same.caseName}「{lineName(same)}」也是 {formatAmount(same.amount)}
            {same.paidOn ? `，${monthDay(same.paidOn)} 付過了` : '，還沒勾'}，先看是不是同一筆。
          </p>
        )}
        <div className="vendor-missing__do">
          <button type="button" className="button button--primary" disabled={busy} onClick={() => filled() && setChoosing(true)}>
            知道是哪一案，記成支出
          </button>
          <button type="submit" className="button button--secondary" disabled={busy}>
            不知道，先列著問廠商
          </button>
          <button type="button" className="button button--quiet" onClick={onCancel}>
            取消
          </button>
        </div>
      </form>
      {choosing && (
        <ChooseCaseSheet
          title="這筆是哪一案的？"
          onClose={() => setChoosing(false)}
          onChoose={async (caseId) => {
            setChoosing(false)
            const line = filled()
            if (line) {
              await onRecord(caseId, line)
            }
          }}
        />
      )}
    </>
  )
}

export default MissingLineForm
