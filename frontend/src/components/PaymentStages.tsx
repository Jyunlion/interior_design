import type { ContractInstallment } from '../api/types.ts'
import { installmentMoment } from '../lib/contracts.ts'
import type { DesignShape } from '../lib/designShapes.ts'
import DesignIcon from './DesignIcon.tsx'
import Money from './Money.tsx'
import TradeIcon from './TradeIcon.tsx'

const stageShapes: Record<Exclude<ContractInstallment['after'], 'trade_start' | 'trade_done'>, DesignShape> = {
  '': 'steps',
  quote_confirmed: 'agreement',
  agreement_signed: 'agreement',
  accepted: 'final',
  settled: 'estimate',
}

function StageIcon({ after, trade, retentionMonths }: ContractInstallment) {
  if (retentionMonths > 0) {
    return <DesignIcon shape="steps" />
  }
  return after === 'trade_start' || after === 'trade_done' ? <TradeIcon trade={trade} size="large" /> : <DesignIcon shape={stageShapes[after]} />
}

function PaymentStages({ installments }: { installments: ContractInstallment[] }) {
  return (
    <ol className="card payment-stages">
      {installments.map((installment, index) => {
        const moment = installmentMoment(installment)
        return (
          <li key={`${installment.name}-${index}`} className="payment-stages__stage">
            <StageIcon {...installment} />
            <span className="group__main">
              <span className="group__title">{installment.name}</span>
              {moment && <span className="muted">{moment}</span>}
            </span>
            <span className="payment-stages__amount">
              <Money amount={installment.amount} />
            </span>
          </li>
        )
      })}
    </ol>
  )
}

export default PaymentStages
