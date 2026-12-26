import type { CashFlow, CashFlowItem } from '../../api/types.ts'
import { outgoingParts, weekLabel, type CashFlowMode, type WeekBalance } from '../../lib/cashFlow.ts'
import { bareAmount } from '../../lib/cashBalance.ts'
import { dipWithin, type DayBalance } from '../../lib/cashPicture.ts'
import type { TrialEntry, TrialRecord } from '../../lib/cashTrial.ts'
import { monthDay } from '../../lib/dateText.ts'
import { unbrokenMoney } from '../../lib/format.ts'
import { usualTrialDays } from '../../lib/nextCase.ts'
import { addDays } from '../../lib/schedule.ts'
import Money from '../Money.tsx'
import CashItemRow from './CashItemRow.tsx'

function signed(amount: number): string {
  return `${amount > 0 ? '+' : ''}${bareAmount(amount)}`
}

type WeekLineProps = { row: WeekBalance; current: boolean; dip: DayBalance | null; known: boolean; originalBalance: number }

function WeekLine({ row, current, dip, known, originalBalance }: WeekLineProps) {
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
        {bareAmount(row.moneyIn)}
      </span>
      <span className="cash-week__number cash-week__wide">
        <span className="visually-hidden">付 </span>
        {bareAmount(row.moneyOut)}
      </span>
      <span className={`cash-week__number${row.net > 0 ? ' cash-in' : ''}`}>
        <span className="visually-hidden">淨收付 </span>
        {signed(row.net)}
      </span>
      <span className={`cash-week__number cash-week__balance${row.balance < 0 && known ? ' text-danger' : ''}`}>
        <span className="visually-hidden">週末結餘 </span>
        {bareAmount(row.balance)}
        {originalBalance !== row.balance && <span className="cash-week__original">原本 {bareAmount(originalBalance)}</span>}
      </span>
    </>
  )
}

function partText(label: string, amount: number, estimated: number): string {
  return `${label} ${unbrokenMoney(amount)}${estimated > 0 ? `（估計 ${unbrokenMoney(estimated)}）` : ''}`
}

export type WeeksTrial = { original: WeekBalance[]; entries: Map<TrialRecord, TrialEntry>; onOpen: (entry: TrialEntry) => void }

type Props = { flow: CashFlow; rows: WeekBalance[]; days: DayBalance[]; mode: CashFlowMode; known: boolean; trial?: WeeksTrial }

function CashWeeks({ flow, rows, days, mode, known, trial }: Props) {
  const all = mode === 'all'
  const spendingLabel = (item: CashFlowItem) => (trial && trial.entries.get(item)?.source !== 'scheduled' ? '試算排的' : '')
  const moneyIn = rows.reduce((sum, row) => sum + row.moneyIn, 0)
  const moneyOut = rows.reduce((sum, row) => sum + row.moneyOut, 0)
  const laterFrom = addDays(flow.today, usualTrialDays)
  const near = rows.filter(({ week }) => week.start < laterFrom)
  const later = rows.slice(near.length)

  const dipOf = (row: WeekBalance) => (known ? dipWithin(row.week, days, row.balance) : null)
  const isShort = (row: WeekBalance) => known && (row.balance < 0 || dipOf(row) !== null)
  const laterShort = later.filter(isShort).length

  function weekRow(row: WeekBalance, index: number) {
    const dip = dipOf(row)
    const short = isShort(row)
    const line = <WeekLine row={row} current={index === 0} dip={dip} known={known} originalBalance={trial?.original[index].balance ?? row.balance} />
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
              {outgoingParts(row.items, spendingLabel).map((part) => (
                <p key={part} className="hint">
                  {part}
                </p>
              ))}
            </div>
            <ul className="cash-week__items">
              {row.items.map((item, position) => (
                <CashItemRow key={`${item.kind}-${item.caseId}-${item.label}-${position}`} item={item} entry={trial?.entries.get(item)} onOpen={trial?.onOpen} />
              ))}
            </ul>
          </details>
        )}
      </li>
    )
  }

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
          {near.map((row, index) => weekRow(row, index))}
        </ul>
        {later.length > 0 && (
          <details className="cash-weeks__later">
            <summary>
              <span>
                {monthDay(later[0].week.start)} 以後 {later.length} 週
              </span>
              {laterShort > 0 && <span className="text-danger">{laterShort} 週不夠</span>}
              <span className="muted">只看大概</span>
            </summary>
            <ul>{later.map((row, index) => weekRow(row, near.length + index))}</ul>
          </details>
        )}
        <div className="cash-week__total" role="group" aria-label={`${flow.days} 天合計`}>
          <strong>{flow.days} 天合計</strong>
          <span>{partText('收', moneyIn, all ? flow.estimatedIn : 0)}</span>
          <span>{partText('付', moneyOut, all ? flow.estimatedOut : 0)}</span>
        </div>
      </div>
    </section>
  )
}

export default CashWeeks
