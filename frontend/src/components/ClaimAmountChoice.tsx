import { unbrokenMoney } from '../lib/format.ts'
import type { ClaimStanding } from '../lib/claimPay.ts'
import '../styles/claim-pay.css'

type Props = { standing: ClaimStanding; asked: number; chosen: string; onChoose: (amount: string) => void }

function ClaimAmountChoice({ standing, asked, chosen, onChoose }: Props) {
  const choices = [
    { label: '照議定的記', amount: standing.left },
    { label: '照師傅請的記', amount: asked },
  ].filter(({ amount }) => amount > 0)
  return (
    <div className="notice notice--warning claim-choice">
      <span>{standing.left > 0 ? `這筆超過議定 ${unbrokenMoney(standing.over)}，要記多少？` : '議定的工錢已經請完，這筆全部超過，還要記嗎？'}</span>
      <div className="segmented" role="group" aria-label="記多少">
        {choices.map(({ label, amount }) => (
          <button key={label} type="button" className={`segmented__option${chosen === String(amount) ? ' segmented__option--active' : ''}`} aria-pressed={chosen === String(amount)} onClick={() => onChoose(String(amount))}>
            {label}
            <span className="claim-choice__amount">{unbrokenMoney(amount)}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

export default ClaimAmountChoice
