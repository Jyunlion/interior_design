import { useRef, useState } from 'react'
import type { VendorLine } from '../../api/types.ts'
import { monthDay } from '../../lib/dateText.ts'
import { formatAmount, formatMoney } from '../../lib/format.ts'
import { useGuardedClose } from '../../lib/unsavedEdits.ts'
import { billedTwice, lineName } from '../../lib/vendorCheck.ts'
import BilledAmountForm from './BilledAmountForm.tsx'
import PenTick from './PenTick.tsx'

export type LineChange = Partial<Pick<VendorLine, 'ticked' | 'vendorAmount'>>
type Props = { line: VendorLine; busy: boolean; onChange: (change: LineChange) => void; onFollowVendor: () => void }

function StatementLine({ line, busy, onChange, onFollowVendor }: Props) {
  const [open, setOpen] = useState(false)
  const row = useRef<HTMLLIElement>(null)
  const close = useGuardedClose(row, () => setOpen(false))
  const { amount, vendorAmount, paidOn, ticked, caseName, trade, spentOn } = line
  const name = lineName(line)
  const differs = !paidOn && vendorAmount !== null && vendorAmount !== amount
  const more = (vendorAmount ?? amount) - amount

  return (
    <li ref={row} className="vendor-line" data-ticked={ticked || undefined} data-paid={paidOn ? true : undefined}>
      <label className="vendor-line__tick">
        <input type="checkbox" className="visually-hidden" checked={ticked} disabled={busy} aria-label={paidOn ? `帳單又列了：${name} ${formatMoney(amount)}` : `${monthDay(spentOn)} ${name} ${caseName} ${formatMoney(amount)}`} onChange={(event) => onChange({ ticked: event.target.checked })} />
        <PenTick />
        <span className="vendor-line__day">{monthDay(spentOn)}</span>
        <span className="vendor-line__what">
          <strong>{name}</strong>
          <span className="muted">
            {[caseName, trade].filter(Boolean).join('，')}
          </span>
          {paidOn && <span className={ticked ? 'text-danger' : 'muted'}>{ticked ? `${monthDay(paidOn)} 付過了，帳單又列` : `${monthDay(paidOn)} 付過了`}</span>}
        </span>
      </label>
      {paidOn ? (
        <span className="vendor-line__amount">
          <span className="money">{formatAmount(amount)}</span>
        </span>
      ) : (
        <button type="button" className="vendor-line__amount" aria-expanded={open} aria-label={`${formatAmount(amount)} 不同？${name}`} onClick={() => (open ? close() : setOpen(true))}>
          <span className="money">{formatAmount(amount)}</span>
          <span className="vendor-line__ask">不同？</span>
        </button>
      )}
      {differs && !open && (
        <div className="vendor-line__differs">
          <p>
            帳單寫 <strong className="money">{formatAmount(vendorAmount)}</strong>，{more > 0 ? '多' : '少'} {formatAmount(Math.abs(more))}
            {billedTwice(line) && '（像是列了兩次）'}
          </p>
          <div className="button-row">
            <button type="button" className="button button--quiet button--small" disabled={busy} aria-label={`帳單才對，改成 ${formatAmount(vendorAmount)}：${name}`} onClick={onFollowVendor}>
              帳單才對，改成 {formatAmount(vendorAmount)}
            </button>
            <button type="button" className="button button--quiet button--small" aria-label={`其實一樣：${name}`} onClick={() => onChange({ vendorAmount: null })}>
              其實一樣
            </button>
          </div>
        </div>
      )}
      {open && (
        <BilledAmountForm
          line={line}
          onNote={(billed) => {
            onChange({ ticked: true, vendorAmount: billed === amount ? null : billed })
            setOpen(false)
          }}
          onCancel={() => setOpen(false)}
        />
      )}
    </li>
  )
}

export default StatementLine
