import { Link } from 'react-router'
import type { CashFlowItem } from '../../api/types.ts'
import { bareAmount } from '../../lib/cashBalance.ts'
import { itemDay, itemLink, itemNote, itemTitle } from '../../lib/cashFlow.ts'
import type { TrialEntry } from '../../lib/cashTrial.ts'
import { monthDay } from '../../lib/dateText.ts'
import { formatNearDate } from '../../lib/format.ts'
import Money from '../Money.tsx'

type Props = { item: CashFlowItem; entry?: TrialEntry; onOpen?: (entry: TrialEntry) => void }

function triedNote({ source, baseOn, baseAmount, on, amount }: TrialEntry): string {
  if (source === 'added') {
    return ''
  }
  if (source === 'next_case') {
    return '再接的案子'
  }
  const was = [baseOn === null ? '沒有日期' : baseOn !== on && (source === 'scheduled' ? monthDay(baseOn) : formatNearDate(baseOn)), amount !== baseAmount && bareAmount(baseAmount)].filter(Boolean)
  return `原本 ${was.join('、')}`
}

function CashItemRow({ item, entry, onOpen }: Props) {
  const tried = entry?.changed === true
  const line = (
    <>
      <span className="group__main">
        <span className="group__title">{itemTitle(item)}</span>
        <span className="row">
          <span className="muted">{itemDay(item)}</span>
          {tried && <span className="badge badge--trial">試算</span>}
          {!tried && item.overdue && <span className="badge badge--overdue">逾期</span>}
          {item.estimated ? <span className="badge badge--estimate">估計</span> : !tried && <span className="badge">確定</span>}
          <span className="muted">{tried ? triedNote(entry) : itemNote(item)}</span>
        </span>
      </span>
      <span className={item.direction === 'in' ? 'cash-in' : 'cash-out'}>
        {item.direction === 'in' ? '+' : '−'}
        <Money amount={item.amount} />
      </span>
    </>
  )
  return (
    <li>
      {entry && onOpen ? (
        <button type="button" className="group__link" onClick={() => onOpen(entry)}>
          {line}
        </button>
      ) : (
        <Link className="group__link" to={itemLink(item)}>
          {line}
        </Link>
      )}
    </li>
  )
}

export default CashItemRow
