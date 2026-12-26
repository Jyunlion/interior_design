import { type ReactNode, useEffect, useRef, useState } from 'react'
import type { CrewBankAccount, Payout, PayoutBoard, PayoutPaidInput } from '../../api/types.ts'
import { validPaidOn } from '../../lib/expenses.ts'
import { formatMoney, runningTotals, wholeAmounts } from '../../lib/format.ts'
import { nextWaiting, paidPayouts, sumOfItems, waitingPayouts } from '../../lib/payouts.ts'
import { revealPanel } from '../../lib/reveal.ts'
import { useGuardedClose } from '../../lib/unsavedEdits.ts'
import ActionBar from '../ActionBar.tsx'
import Money from '../Money.tsx'
import PaidOnField from '../PaidOnField.tsx'
import PayoutRows from './PayoutRows.tsx'
import PayoutTape from './PayoutTape.tsx'
import TransferCard from './TransferCard.tsx'
import { formatDay } from '../../lib/dateText.ts'

const secondTapMs = 700

type Props = {
  board: PayoutBoard
  busy: boolean
  notice?: ReactNode
  onPay: (payout: Payout, input: PayoutPaidInput) => Promise<void>
  onUndo: (payout: Payout) => void
  onRefresh: (payout: Payout) => void
  onDrop: (payout: Payout) => void
  onAccount: (payout: Payout, account: CrewBankAccount) => Promise<void>
  onTell: () => void
}

function TransferStep({ board, busy, notice, onPay, onUndo, onRefresh, onDrop, onAccount, onTell }: Props) {
  const [openId, setOpenId] = useState<number | null>(null)
  const [skipped, setSkipped] = useState<number[]>([])
  const [cashIds, setCashIds] = useState<ReadonlySet<number>>(new Set())
  const [otherDay, setOtherDay] = useState('')
  const [settledId, setSettledId] = useState(() => nextWaiting(board, null, [])?.id ?? null)
  const area = useRef<HTMLDivElement>(null)
  const current = nextWaiting(board, openId, skipped)
  const currentId = current?.id ?? null
  const shownId = useRef(currentId)
  const paid = paidPayouts(board)
  const waiting = waitingPayouts(board)
  const paidSum = paid.reduce((sum, { total }) => sum + total, 0)
  const wholeSum = board.payouts.reduce((sum, { total }) => sum + total, 0)

  useEffect(() => {
    const timer = window.setTimeout(() => setSettledId(currentId), secondTapMs)
    return () => window.clearTimeout(timer)
  }, [currentId])

  useEffect(() => {
    if (shownId.current !== currentId) {
      shownId.current = currentId
      revealPanel(area.current)
    }
  }, [currentId])

  const openGuarded = useGuardedClose(area, setOpenId)
  const skipGuarded = useGuardedClose(area, (id: number) => {
    setSkipped((ids) => [...ids.filter((other) => other !== id), id])
    setOpenId(null)
  })
  const payGuarded = useGuardedClose(area, (payout: Payout, byCash: boolean) => void onPay(payout, { paidOn: otherDay, byCash }))

  if (!current) {
    return null
  }
  const byCash = cashIds.has(current.id)
  const amount = formatMoney(current.total)
  const dayWrong = otherDay !== '' && !validPaidOn(otherDay)

  return (
    <>
      <section className="payout-progress" aria-label="轉帳進度">
        <PayoutTape label={`已轉 ${formatMoney(paidSum)}，共 ${formatMoney(wholeSum)}`} filled={paidSum} total={wholeSum} marks={runningTotals(board.payouts.map(({ total }) => total)).slice(0, -1)}>
          <span>
            <strong>
              第 {paid.length + 1} 位，共 {board.payouts.length} 位
            </strong>
          </span>
          <span>
            還有 <Money amount={wholeSum - paidSum} />
          </span>
        </PayoutTape>
      </section>
      {notice}
      <div ref={area} className="stack payout-current">
        <TransferCard
          key={current.id}
          payout={current}
          byCash={byCash}
          onByCash={(cash) =>
            setCashIds((ids) => {
              const next = new Set(ids)
              if (cash) {
                next.add(current.id)
              } else {
                next.delete(current.id)
              }
              return next
            })
          }
          onAccount={(account) => onAccount(current, account)}
        />
      </div>
      <details className="payout-day" open={otherDay !== '' || undefined}>
        <summary>付款日：{otherDay && !dayWrong ? formatDay(otherDay) : '今天'}</summary>
        <PaidOnField value={otherDay || board.today} onChange={setOtherDay} />
        {dayWrong && <p className="error-text">付款日不能晚於今天</p>}
      </details>
      <section className="stack" aria-label="這次的名單">
        <h2 className="section-title">
          <span>這次的名單</span>
          {paid.some(({ toldAt }) => !toldAt) && (
            <button type="button" className="button button--quiet button--small payout-all" onClick={onTell}>
              先通知已付的 {paid.length} 位
            </button>
          )}
        </h2>
        <PayoutRows payouts={board.payouts} currentId={current.id} busy={busy} onOpen={openGuarded} onUndo={onUndo} />
        <button type="button" className="button button--quiet" disabled={busy} onClick={() => onDrop(current)}>
          這次先不付{current.name}
        </button>
      </section>
      <ActionBar>
        {waiting.length > 1 && (
          <button type="button" className="button button--secondary" aria-label={`先跳過${current.name}`} disabled={busy} onClick={() => skipGuarded(current.id)}>
            先跳過
          </button>
        )}
        {current.changed ? (
          <button type="button" className="button button--primary" disabled={busy} onClick={() => onRefresh(current)}>
            {wholeAmounts(`改成 ${formatMoney(sumOfItems(current.items))}`)}
          </button>
        ) : (
          <button type="button" className="button button--primary payout-done" disabled={busy || dayWrong || settledId !== current.id} aria-label={`${byCash ? '付好了' : '轉好了'}：${current.name} ${amount}`} onClick={() => payGuarded(current, byCash)}>
            <span>{busy ? '記錄中…' : byCash ? '付好了' : '轉好了'}</span>
            <small>
              {current.name} {amount}
            </small>
          </button>
        )}
      </ActionBar>
    </>
  )
}

export default TransferStep
