import type { ReactNode } from 'react'
import Money from '../Money.tsx'
import '../../styles/installment-tape.css'
import '../../styles/peer-tape.css'

type Props = { contract: number; received: number; spent: number; children?: ReactNode }

function PeerMoneyTape({ contract, received, spent, children }: Props) {
  const longest = Math.max(contract, received, spent)
  const lanes = [
    { look: 'contract', name: '合約金額', amount: contract },
    { look: 'received', name: '已收款', amount: received },
    { look: 'spent', name: '支出', amount: spent },
  ]
  return (
    <div className="card stack peer-tape">
      {longest > 0 && (
        <div className="peer-tape__lanes" aria-hidden="true">
          {lanes.map(({ look, amount }) => (
            <span key={look} className={`peer-tape__lane peer-tape__lane--${look}`} style={{ width: `${(Math.max(amount, 0) / longest) * 100}%` }} />
          ))}
        </div>
      )}
      <dl className="tape-legend">
        {lanes.map(({ look, name, amount }) => (
          <div key={look}>
            <dt>
              <span className={`peer-tape__swatch peer-tape__lane--${look}`} aria-hidden="true" />
              {name}
            </dt>
            <dd>
              <Money amount={amount} />
            </dd>
          </div>
        ))}
        {children}
      </dl>
    </div>
  )
}

export default PeerMoneyTape
