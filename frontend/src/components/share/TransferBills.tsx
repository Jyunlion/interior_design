import { splitTransfer, totalDue, type TransferBill } from '../../lib/transferBills.ts'
import Money from '../Money.tsx'
import '../../styles/transfer-bills.css'

type ChoiceProps = { bills: TransferBill[]; thisBillId?: number; amount: number | null; onChoose: (amount: number) => void }

export function TransferChoice({ bills, thisBillId, amount, onChoose }: ChoiceProps) {
  const options = [
    { label: bills[0].id === thisBillId ? '只有這筆' : `只有${bills[0].name}`, total: bills[0].due },
    { label: `全部 ${bills.length} 筆`, total: totalDue(bills) },
  ]
  return (
    <div className="transfer-bills__choice" role="group" aria-label="這次匯了哪幾筆">
      {options.map(({ label, total }) => (
        <button key={label} type="button" className="transfer-bills__option" aria-pressed={amount === total} onClick={() => onChoose(total)}>
          <span>{label}</span>
          <Money amount={total} />
        </button>
      ))}
    </div>
  )
}

type SplitProps = { bills: TransferBill[]; amount: number | null }

export function TransferSplit({ bills, amount }: SplitProps) {
  if (amount === null || amount <= 0 || amount > totalDue(bills)) {
    return null
  }
  return (
    <div className="transfer-bills__split">
      <p id="transfer-split-title">這筆匯款會算在</p>
      <ul aria-labelledby="transfer-split-title">
        {splitTransfer(bills, amount).map((part) => (
          <li key={part.id} className={part.amount === 0 ? 'muted' : undefined}>
            <span>{part.name}</span>
            <span>
              {part.amount > 0 && <Money amount={part.amount} />}
              {part.left > 0 && (
                <small className="muted">
                  還差 <Money amount={part.left} />
                </small>
              )}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
