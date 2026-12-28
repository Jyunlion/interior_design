import { Link } from 'react-router'
import type { ReceivablesOverview } from '../../api/types.ts'
import { duePayables } from '../../lib/expenses.ts'
import { formatMoney } from '../../lib/format.ts'
import { sumOf } from '../../lib/moneyDue.ts'
import { type MoneyView, rememberMoneyView } from '../../lib/moneyView.ts'
import Money from '../Money.tsx'

type SideProps = { view: MoneyView; shown: MoneyView; title: string; total: number; late: number; lateText: string; calmText: string; restText?: string }

function Side({ view, shown, title, total, late, lateText, calmText, restText }: SideProps) {
  return (
    <Link className="money-switch__side" to={`#${view}`} replace aria-current={view === shown ? 'true' : undefined} onClick={() => rememberMoneyView(view)}>
      <span className="money-switch__title">{title}</span>
      <Money className="money-switch__total" amount={total} />
      {late > 0 ? <span className="text-danger">{`${lateText} ${formatMoney(late)}`}</span> : <span className="muted">{calmText}</span>}
      {restText && late > 0 && late < total && <span className="muted">{restText}</span>}
    </Link>
  )
}

function MoneySwitch({ shown, overview, today }: { shown: MoneyView; overview: ReceivablesOverview; today: string }) {
  return (
    <nav className="money-switch" aria-label="該收與該付">
      <Side view="collect" shown={shown} title="已請款未收" total={overview.outstanding} late={overview.overdue} lateText="逾期" calmText="沒有逾期" />
      <Side view="pay" shown={shown} title="還沒付師傅" total={sumOf(overview.payables)} late={sumOf(duePayables(overview.payables, today))} lateText="該付了" calmText="還沒到付款日" restText="其他還沒到付款日" />
    </nav>
  )
}

export default MoneySwitch
