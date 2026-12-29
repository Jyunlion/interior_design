import { Link } from 'react-router'
import type { ReceivablesOverview } from '../../api/types.ts'
import { duePayables } from '../../lib/expenses.ts'
import { sumOf } from '../../lib/moneyDue.ts'
import { type MoneyView, rememberMoneyView } from '../../lib/moneyView.ts'
import Money from '../Money.tsx'

type SideProps = { view: MoneyView; shown: MoneyView; title: string; total: number; late: number; lateText: string; calmText: string; waiting?: number }

function Side({ view, shown, title, total, late, lateText, calmText, waiting = 0 }: SideProps) {
  const calm = late === 0 && (total > 0 || waiting === 0)
  return (
    <Link className="money-switch__side" to={`#${view}`} replace aria-current={view === shown ? 'true' : undefined} onClick={() => rememberMoneyView(view)}>
      <span className="money-switch__title">
        {title} {late > 0 && <span className="badge badge--overdue">{lateText}</span>}
      </span>
      <Money className={`money-switch__first${late > 0 ? ' text-danger' : ''}`} amount={late || total} />
      <span className="money-switch__rest">
        {late > 0 && (
          <span className="money-switch__row">
            總共 <Money amount={total} />
          </span>
        )}
        {calm && <span className="muted">{calmText}</span>}
        {waiting > 0 && (
          <span className="money-switch__row text-warning">
            待核對 <Money amount={waiting} />
          </span>
        )}
      </span>
    </Link>
  )
}

function MoneySwitch({ shown, overview, today }: { shown: MoneyView; overview: ReceivablesOverview; today: string }) {
  return (
    <nav className="money-switch" aria-label="該收與該付">
      <Side view="collect" shown={shown} title="已請款未收" total={overview.outstanding} late={overview.overdue} lateText="逾期" calmText="沒有逾期" />
      <Side view="pay" shown={shown} title="還沒付師傅" total={sumOf(overview.payables)} late={sumOf(duePayables(overview.payables, today))} lateText="該付了" calmText="還沒到付款日" waiting={sumOf(overview.pendingClaims ?? [])} />
    </nav>
  )
}

export default MoneySwitch
