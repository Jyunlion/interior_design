import { type ReactNode, useState } from 'react'
import { Link } from 'react-router'
import type { PayoutBoard, PayoutExpense, PayoutPayee, PendingCrewClaim } from '../../api/types.ts'
import { formatMoney } from '../../lib/format.ts'
import { chosenOf, firstChoice, payeesWhen, sumOfItems, usualItems } from '../../lib/payouts.ts'
import ActionBar from '../ActionBar.tsx'
import Money from '../Money.tsx'
import MoneyFold from '../MoneyFold.tsx'
import PayeePick from './PayeePick.tsx'
import PayoutTape from './PayoutTape.tsx'
import { formatDay } from '../../lib/dateText.ts'
import { crewClaimsAnchor } from '../../lib/casePlaces.ts'

function Balance({ now, total }: { now: number; total: number }) {
  const left = now - total
  const over = left < 0
  const answer = over ? `帳上約 ${formatMoney(now)}，還差 ${formatMoney(-left)}` : `付完帳上約剩 ${formatMoney(left)}`
  return (
    <PayoutTape label={answer} filled={total} total={Math.max(now, 0)} over={over}>
      <span className={over ? 'text-danger' : undefined}>{answer}</span>
    </PayoutTape>
  )
}

function PendingClaims({ claims }: { claims: PendingCrewClaim[] }) {
  if (claims.length === 0) {
    return null
  }
  return (
    <section className="stack" aria-label="師傅請款，還沒核對">
      <h2 className="section-title">
        <span>師傅請款，還沒核對</span>
        <Money amount={sumOfItems(claims)} />
      </h2>
      <p className="hint">核對並記成支出後，才會列進要付的名單。</p>
      <ul className="group">
        {claims.map(({ id, caseId, caseName, trade, payee, amount }) => (
          <li key={id}>
            <Link className="group__link" to={`/cases/${caseId}?tab=expenses#${crewClaimsAnchor}`}>
              <span className="group__main">
                <span className="group__title">{payee}</span>
                <span className="muted">{[caseName, trade].filter(Boolean).join('・')}</span>
              </span>
              <span className="payout-claim__amount">
                <Money amount={amount} />
                <span className="muted">去核對</span>
              </span>
              <span className="chevron" aria-hidden="true">
                ›
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

function picksAny(payees: PayoutPayee[], picked: ReadonlySet<number>): boolean {
  return payees.some(({ items }) => items.some(({ expenseId }) => picked.has(expenseId)))
}

type Props = { board: PayoutBoard; busy: boolean; notice?: ReactNode; onStart: (expenses: PayoutExpense[]) => void; onCancel?: () => void }

function ChoosePayees({ board, busy, notice, onStart, onCancel }: Props) {
  const [picked, setPicked] = useState(() => firstChoice(board))
  const { people, total, notDue, expenses } = chosenOf(board, picked)
  const now = payeesWhen(board, 'now')
  const week = payeesWhen(board, 'week')
  const later = payeesWhen(board, 'later')
  const [weekOpen, setWeekOpen] = useState(() => now.length === 0 || picksAny(week, picked))
  const [laterOpen, setLaterOpen] = useState(() => now.length + week.length === 0 || picksAny(later, picked))
  const withoutAccount = now.filter(({ bankAccount }) => !bankAccount).length
  const nothingDue = now.length + week.length === 0

  function pick(ids: number[], chosen: boolean) {
    setPicked((current) => {
      const next = new Set(current)
      ids.forEach((id) => (chosen ? next.add(id) : next.delete(id)))
      return next
    })
  }

  const dueInFold = (payees: PayoutPayee[]) => sumOfItems(payees.flatMap((payee) => usualItems(payee, board)))

  const pickAll = (payees: PayoutPayee[], section: string) => {
    const usual = payees.flatMap((payee) => usualItems(payee, board)).map(({ expenseId }) => expenseId)
    const allPicked = usual.every((id) => picked.has(id))
    const label = allPicked ? '全部不選' : '全選'
    return (
      <button type="button" className="button button--quiet button--small payout-all" aria-label={`${label}：${section}`} onClick={() => pick(usual, !allPicked)}>
        {label}
      </button>
    )
  }

  const rows = (payees: PayoutPayee[]) => (
    <ul className="group">
      {payees.map((payee) => (
        <PayeePick key={payee.key} payee={payee} board={board} picked={picked} onPick={pick} />
      ))}
    </ul>
  )

  return (
    <>
      <section className="card payout-sum" aria-label="這次要付的">
        <p className="payout-sum__line" role="status">
          <span>{people > 0 ? `選了 ${people} 位，共` : '還沒選人'}</span>
          <Money amount={total} />
        </p>
        {notDue > 0 && <p className="muted payout-sum__later">{notDue === total ? '都還沒到付款日' : `其中 ${formatMoney(notDue)} 還沒到付款日`}</p>}
        {board.cashNow !== null ? (
          <Balance now={board.cashNow} total={total} />
        ) : (
          <Link className="payout-sum__cash" to="/money/cash-flow">
            填帳上現金，看付完剩多少 ›
          </Link>
        )}
      </section>
      {notice}
      {board.payees.length === 0 && <p className="empty">沒有還沒付師傅的錢。</p>}
      {now.length > 0 && (
        <section className="stack" aria-label="該付了">
          <h2 className="section-title">
            <span>該付了</span>
            {pickAll(now, '該付了')}
          </h2>
          {withoutAccount > 0 && <p className="muted payout-accounts">{withoutAccount} 位還沒有帳號，轉帳時再補</p>}
          {rows(now)}
        </section>
      )}
      <PendingClaims claims={board.pendingClaims} />
      {week.length > 0 && (
        <section aria-label="這週到期">
          <MoneyFold title="這週到期" count={week.length} unit="位" total={dueInFold(week)} open={weekOpen} onOpenChange={setWeekOpen}>
            <div className="payout-fold__tools">
              <span className="muted">到 {formatDay(board.weekEnd)}</span>
              {pickAll(week, '這週到期')}
            </div>
            {rows(week)}
          </MoneyFold>
        </section>
      )}
      {nothingDue && later.length > 0 && <p className="empty">這週沒有到期的師傅款。</p>}
      {later.length > 0 && (
        <section aria-label="還沒到付款日">
          <MoneyFold title="還沒到付款日" count={later.length} unit="位" total={dueInFold(later)} open={laterOpen} onOpenChange={setLaterOpen}>
            {rows(later)}
          </MoneyFold>
        </section>
      )}
      {board.payees.length > 0 && (
        <ActionBar>
          {onCancel && (
            <button type="button" className="button button--secondary" onClick={onCancel}>
              不改了
            </button>
          )}
          <button type="button" className="button button--primary" disabled={busy || people === 0} onClick={() => onStart(expenses)}>
            {people === 0 ? '先勾要付的人' : busy ? '處理中…' : `開始付這 ${people} 位`}
          </button>
        </ActionBar>
      )}
    </>
  )
}

export default ChoosePayees
