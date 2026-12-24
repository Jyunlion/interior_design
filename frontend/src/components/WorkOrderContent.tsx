import type { WorkOrderLine, WorkOrderPayment, WorkOrderStage } from '../api/types.ts'
import { lineTitle, quantityText } from '../lib/crewPrices.ts'
import { lineAmount, unbrokenMoney } from '../lib/format.ts'
import { materialsText, orderDatesText, paymentText } from '../lib/workOrders.ts'
import { stagePaymentText } from '../lib/stagePayments.ts'
import Money from './Money.tsx'
import '../styles/work-order.css'

type Content = {
  total: number
  lines: Pick<WorkOrderLine, 'name' | 'space' | 'unit' | 'quantityMilli' | 'unitPrice'>[]
  withMaterials: boolean
  startsOn: string
  endsOn: string
  payment: WorkOrderPayment
  payStages?: WorkOrderStage[]
  paymentNote: string
  note: string
}

type Props = { order: Content; visit?: { startsOn: string; endsOn: string } }

function WorkOrderContent({ order, visit }: Props) {
  const moved = Boolean(visit && order.startsOn && (visit.startsOn !== order.startsOn || visit.endsOn !== order.endsOn))
  const terms = [
    { label: '材料', text: materialsText(order.withMaterials) },
    { label: '日期', text: orderDatesText(order) },
    { label: '付款', text: stagePaymentText(order) || paymentText(order) },
    { label: '備註', text: order.note },
  ].filter(({ text }) => text)
  return (
    <div className="work-order">
      <ul className="work-order__lines">
        {order.lines.map((line, index) => (
          <li key={index}>
            <span className="work-order__name">
              {line.quantityMilli < 0 && <span className="badge badge--warning">減</span>} {lineTitle(line)}
              <span className="muted">
                {quantityText(Math.abs(line.quantityMilli), line.unit)}
                {line.unitPrice > 0 && ` × ${unbrokenMoney(line.unitPrice)}`}
              </span>
            </span>
            {line.unitPrice > 0 && <Money amount={lineAmount(line.quantityMilli, line.unitPrice)} />}
          </li>
        ))}
      </ul>
      <p className="work-order__total">
        <span>合計</span>
        <Money amount={order.total} />
      </p>
      <dl className="work-order__terms">
        {terms.map(({ label, text }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd className="pre-wrap">{text}</dd>
          </div>
        ))}
      </dl>
      {moved && visit && <p className="muted">進場日已改成 {orderDatesText(visit)}，以進場日為準，工錢和項目不變。</p>}
    </div>
  )
}

export default WorkOrderContent
