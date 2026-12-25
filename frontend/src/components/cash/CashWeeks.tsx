import { Link } from 'react-router'
import type { CashFlow, CashFlowItem } from '../../api/types.ts'
import { itemDay, itemLink, itemNote, itemTitle, outgoingParts, weekLabel, type CashFlowMode, type WeekBalance } from '../../lib/cashFlow.ts'
import { dipWithin, type DayBalance } from '../../lib/cashPicture.ts'
import { monthDay } from '../../lib/dateText.ts'
import { formatMoney, unbrokenMoney } from '../../lib/format.ts'
import Money from '../Money.tsx'

function plain(amount: number): string {
  return formatMoney(amount).replace('NT$ ', '')
}

function signed(amount: number): string {
  return `${amount > 0 ? '+' : ''}${plain(amount)}`
}

function ItemRow({ item }: { item: CashFlowItem }) {
  return (
    <li>
      <Link className="group__link" to={itemLink(item)}>
        <span className="group__main">
          <span className="group__title">
            {itemTitle(item)}
          </span>
          <span className="row">
            <span className="muted">{itemDay(item)}</span>
            {item.overdue && <span className="badge badge--overdue">逾期</span>}
            {item.estimated ? <span className="badge badge--estimate">估計</span> : <span className="badge">確定</span>}
            <span className="muted">{itemNote(item)}</span>
          </span>
        </span>
        <span className={item.direction === 'in' ? 'cash-in' : 'cash-out'}>
          {item.direction === 'in' ? '+' : '−'}
          <Money amount={item.amount} />
        </span>
      </Link>
    </li>
  )
}

function WeekLine({ row, current, dip, known }: { row: WeekBalance; current: boolean; dip: DayBalance | null; known: boolean }) {
  return (
    <>
      <span className="cash-week__dates">
        <span className="cash-week__whole">{weekLabel(row.week)}</span> {current && <span className="muted cash-week__whole">本週</span>}
        {dip && (
          <span className="cash-week__dip text-danger">
            {monthDay(dip.on)} 差 <Money amount={Math.abs(dip.balance)} />
          </span>
        )}
      </span>
      <span className="cash-week__number cash-week__wide">
        <span className="visually-hidden">收 </span>
        {plain(row.moneyIn)}
      </span>
      <span className="cash-week__number cash-week__wide">
        <span className="visually-hidden">付 </span>
        {plain(row.moneyOut)}
      </span>
      <span className={`cash-week__number${row.net > 0 ? ' cash-in' : ''}`}>
        <span className="visually-hidden">淨收付 </span>
        {signed(row.net)}
      </span>
      <span className={`cash-week__number cash-week__balance${row.balance < 0 && known ? ' text-danger' : ''}`}>
        <span className="visually-hidden">週末結餘 </span>
        {plain(row.balance)}
      </span>
    </>
  )
}

function partText(label: string, amount: number, estimated: number): string {
  return `${label} ${unbrokenMoney(amount)}${estimated > 0 ? `（估計 ${unbrokenMoney(estimated)}）` : ''}`
}

type Props = { flow: CashFlow; rows: WeekBalance[]; days: DayBalance[]; mode: CashFlowMode; known: boolean }

function CashWeeks({ flow, rows, days, mode, known }: Props) {
  const all = mode === 'all'
  const moneyIn = rows.reduce((sum, row) => sum + row.moneyIn, 0)
  const moneyOut = rows.reduce((sum, row) => sum + row.moneyOut, 0)
  return (
    <section className="stack cash-weeks" aria-label="每週收付">
      <h2 className="section-title">
        每週收付
        {!known && <span className="muted">從 0 起算</span>}
      </h2>
      <div className="group">
        <div className="cash-week__line cash-week__head" aria-hidden="true">
          <span>NT$</span>
          <span className="cash-week__number cash-week__wide">收</span>
          <span className="cash-week__number cash-week__wide">付</span>
          <span className="cash-week__number">淨收付</span>
          <span className="cash-week__number">週末結餘</span>
        </div>
        <ul>
          {rows.map((row, index) => {
            const dip = known ? dipWithin(row.week, days, row.balance) : null
            const short = known && (row.balance < 0 || dip !== null)
            const line = <WeekLine row={row} current={index === 0} dip={dip} known={known} />
            return (
              <li key={row.week.start} className={`cash-week${short ? ' cash-week--short' : ''}`} aria-label={`${weekLabel(row.week)} 這週`}>
                {row.items.length === 0 ? (
                  <div className="cash-week__line">{line}</div>
                ) : (
                  <details>
                    <summary className="cash-week__line">{line}</summary>
                    <div className="cash-week__body">
                      <p>{partText('收', row.moneyIn, all ? row.week.estimatedIn : 0)}</p>
                      <p>{partText('付', row.moneyOut, all ? row.week.estimatedOut : 0)}</p>
                      {outgoingParts(row.items).map((part) => (
                        <p key={part} className="hint">
                          {part}
                        </p>
                      ))}
                    </div>
                    <ul className="cash-week__items">
                      {row.items.map((item, position) => (
                        <ItemRow key={`${item.kind}-${item.caseId}-${item.label}-${position}`} item={item} />
                      ))}
                    </ul>
                  </details>
                )}
              </li>
            )
          })}
        </ul>
        <div className="cash-week__total" role="group" aria-label={`${flow.days} 天合計`}>
          <strong>{flow.days} 天合計</strong>
          <span>{partText('收', moneyIn, all ? flow.estimatedIn : 0)}</span>
          <span>{partText('付', moneyOut, all ? flow.estimatedOut : 0)}</span>
        </div>
      </div>
      {flow.unscheduledCount > 0 && (
        <p className="hint">
          另有 {flow.unscheduledCount} 筆還沒請款的款項（<Money amount={flow.unscheduledAmount} />
          ）沒有日期可推算，沒列入；在案件填「預計開工」與「預計完工」就會依工期估計。
        </p>
      )}
    </section>
  )
}

export default CashWeeks
