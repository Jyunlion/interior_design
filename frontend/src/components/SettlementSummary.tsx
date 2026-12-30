import type { ReactNode } from 'react'
import type { ClientRefund, Settlement } from '../api/types.ts'
import { settlementParts, settlementTape, type TapePiece } from '../lib/settlementTape.ts'
import Money from './Money.tsx'
import '../styles/installment-tape.css'
import '../styles/settlement-summary.css'

const narrowestNamed = 16

const pieceNames: Partial<Record<TapePiece['key'], string>> = { contract: '合約', added: '追加', deducted: '追減', received: '已收', held: '保留', due: '尾款', overpaid: '溢收' }

function TapeRow({ pieces }: { pieces: TapePiece[] }) {
  return (
    <span className="settlement-tape__row">
      {pieces.map(({ key, percent }) => (
        <span key={key} className={`settlement-tape__piece settlement-tape__piece--${key}`} style={{ width: `${percent}%` }}>
          {percent >= narrowestNamed && pieceNames[key]}
        </span>
      ))}
    </span>
  )
}

type Props = { settlement: Settlement; refunds?: ClientRefund[]; result: { label: string; amount: number }; settled?: boolean; children?: ReactNode }

function SettlementSummary({ settlement, refunds = [], result, settled = false, children }: Props) {
  const { whole, split } = settlementTape(settlement)
  const apart = [
    { label: '設計費尚餘', amount: settlement.designBalance },
    { label: '代墊款尚餘', amount: settlement.advanceBalance ?? 0 },
  ].filter(({ amount }) => amount > 0)
  return (
    <section className={`card stack settlement-summary${settled ? ' settlement-summary--settled' : ''}`} aria-label={result.label}>
      <p className="settlement-summary__result">
        {result.label}
        <Money amount={result.amount} />
      </p>
      <div className="settlement-tape" aria-hidden="true">
        <TapeRow pieces={whole} />
        <TapeRow pieces={split} />
      </div>
      <dl className="tape-legend">
        {settlementParts(settlement, refunds).map(({ key, label, amount }) => (
          <div key={key}>
            <dt>
              <span className={`settlement-tape__swatch settlement-tape__piece--${key}`} aria-hidden="true" />
              {label}
            </dt>
            <dd>
              <Money amount={amount} />
            </dd>
          </div>
        ))}
      </dl>
      {apart.length > 0 && (
        <dl className="tape-legend settlement-summary__apart" aria-label="另計，不含在上面">
          {apart.map(({ label, amount }) => (
            <div key={label}>
              <dt>另計：{label}</dt>
              <dd>
                <Money amount={amount} />
              </dd>
            </div>
          ))}
        </dl>
      )}
      {children}
    </section>
  )
}

export default SettlementSummary
