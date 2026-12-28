import { useState } from 'react'
import { Link } from 'react-router'
import type { CrewContact, Payable } from '../api/types.ts'
import '../styles/payables-list.css'
import { duePayables, duePayableText, isPayableDue, namesakeText, payableMessage, payablesByPayee, validPaidOn, type PayeeDues } from '../lib/expenses.ts'
import { formatNearDate, formatMoney, todayInTaipei, unbrokenMoney } from '../lib/format.ts'
import { foldRows } from '../lib/foldRows.ts'
import { lineShareUrl } from '../lib/share.ts'
import { useWideScreen } from '../lib/useWideScreen.ts'
import WithholdingHint from './labor/WithholdingHint.tsx'
import Money from './Money.tsx'
import MoneyFold from './MoneyFold.tsx'
import MoreRows from './MoreRows.tsx'
import PaidOnField from './PaidOnField.tsx'
import PayeeContactLink from './PayeeContactLink.tsx'

type MarkPaid = (items: Payable[], paidOn: string) => Promise<void>

function sumOf(items: Payable[]): number {
  return items.reduce((sum, { amount }) => sum + amount, 0)
}

function ConfirmPaid({ payee, items, today, onPaid, onCancel }: { payee: string; items: Payable[]; today: string; onPaid: MarkPaid; onCancel: () => void }) {
  const [busy, setBusy] = useState(false)
  const [paidOn, setPaidOn] = useState(todayInTaipei)
  const notDue = items.filter((item) => !isPayableDue(item, today))
  return (
    <div className="stack payables__confirm">
      <p>
        確定已付給{payee}
        {items.length > 1 && '共'} <Money amount={sumOf(items)} />
        {items.length > 1 && `（${items.length} 筆）`}？
        {notDue.length > 0 && notDue.length < items.length && `其中 ${unbrokenMoney(sumOf(notDue))}（${notDue.length} 筆）還沒到付款日。`}
      </p>
      {items.length > 1 && items[0].person?.nameOnly && <p className="text-warning">{payee}不在通訊錄，這 {items.length} 筆只看名字算成同一位。不是同一位就先取消，按「只標這筆已付」分次標。</p>}
      <WithholdingHint items={items} />
      <PaidOnField value={paidOn} onChange={setPaidOn} />
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" onClick={onCancel}>
          取消
        </button>
        <button
          type="button"
          className="button button--primary"
          disabled={busy || !validPaidOn(paidOn)}
          onClick={async () => {
            setBusy(true)
            await onPaid(items, paidOn)
            setBusy(false)
            onCancel()
          }}
        >
          確定已付
        </button>
      </div>
    </div>
  )
}

function PayableRow({ payee, payable, today, onlyOne, onPaid }: { payee: string; payable: Payable; today: string; onlyOne: boolean; onPaid: MarkPaid }) {
  const [confirming, setConfirming] = useState(false)
  const due = isPayableDue(payable, today)
  return (
    <li>
      <Link className="group__link" to={`/cases/${payable.caseId}?tab=expenses`}>
        <span className="group__main">
          <span className="group__title">{[payable.caseName, payable.trade].filter(Boolean).join('・')}</span>
          <span className="muted">{formatNearDate(payable.spentOn)}</span>
          {due && <span className={payable.dueOn === today ? 'text-warning' : 'text-danger'}>{duePayableText(payable, today)}</span>}
        </span>
        <Money amount={payable.amount} />
        <span className="chevron" aria-hidden="true">
          ›
        </span>
      </Link>
      {!onlyOne &&
        (confirming ? (
          <ConfirmPaid payee={payee} items={[payable]} today={today} onPaid={onPaid} onCancel={() => setConfirming(false)} />
        ) : (
          <div className="payables__mark">
            <button type="button" className="button button--quiet button--small" aria-label={`只標這筆已付：${payable.caseName} ${formatMoney(payable.amount)}`} onClick={() => setConfirming(true)}>
              只標這筆已付
            </button>
          </div>
        ))}
    </li>
  )
}

type PayeeFoldProps = { dues: PayeeDues; due: Payable[]; contacts: CrewContact[] | null; today: string; open: boolean; sendsFirst: boolean; onOpenChange: (open: boolean) => void; onPaid: MarkPaid }

function PayeeFold({ dues, due, contacts, today, open, sendsFirst, onOpenChange, onPaid }: PayeeFoldProps) {
  const [confirming, setConfirming] = useState(false)
  const which = namesakeText(dues)
  const trades = [...new Set(dues.items.map((item) => item.trade).filter(Boolean))]
  return (
    <li>
      <details className="payables__payee" open={open} onToggle={(event) => onOpenChange(event.currentTarget.open)}>
        <summary className="payables__summary">
          <span className="group__main">
            <strong>{dues.payee}</strong>
            {due.length > 0 ? (
              <>
                <span className="text-danger">
                  {due.length} 筆到付款日了
                  {due.length < dues.items.length && `，${unbrokenMoney(sumOf(due))}`}
                </span>
                {due.length < dues.items.length && <span className="muted">另 {dues.items.length - due.length} 筆還沒到付款日</span>}
              </>
            ) : (
              <span className="muted">{dues.items.length} 筆</span>
            )}
            {which && <span className="muted">{which}</span>}
          </span>
          <Money amount={dues.total} />
        </summary>
        <div className="payables__body stack">
          <PayeeContactLink payee={dues.payee} trades={trades} contacts={which ? null : contacts} />
          <ul className="group">
            {dues.items.map((item) => (
              <PayableRow key={item.expenseId} payee={dues.payee} payable={item} today={today} onlyOne={dues.items.length === 1} onPaid={onPaid} />
            ))}
          </ul>
          {confirming ? (
            <ConfirmPaid payee={dues.payee} items={dues.items} today={today} onPaid={onPaid} onCancel={() => setConfirming(false)} />
          ) : (
            <div className="button-row">
              <a className={`button ${sendsFirst ? 'button--line' : 'button--secondary'} button--small`} href={lineShareUrl(payableMessage(dues))} target="_blank" rel="noreferrer">
                傳對帳明細給{dues.payee}
              </a>
              <button type="button" className="button button--secondary button--small" onClick={() => setConfirming(true)}>
                {dues.items.length === 1 ? '標記已付' : '全部標記已付'}
              </button>
            </div>
          )}
        </div>
      </details>
    </li>
  )
}

type Props = { payables: Payable[]; payoutsLeft?: number; contacts: CrewContact[] | null; today: string; arrived: boolean; onPaid: MarkPaid }

const payeesFirst = 3
const payeesFirstOnDesk = 6

function PayablesList({ payables, payoutsLeft = 0, contacts, today, arrived, onPaid }: Props) {
  const wide = useWideScreen()
  const due = duePayables(payables, today)
  const [toggled, setToggled] = useState<Record<string, boolean>>({})
  const [laterShown, setLaterShown] = useState(false)
  const payees = payablesByPayee(payables)
  const dueOf = (dues: PayeeDues) => due.filter((item) => dues.items.includes(item))
  const firstDue = (dues: PayeeDues) => due.findIndex((item) => dues.items.includes(item))
  const duePayees = payees.filter((dues) => firstDue(dues) >= 0).sort((a, b) => firstDue(a) - firstDue(b))
  const { first: firstDuePayees, hidden: hiddenDue } = arrived ? { first: duePayees, hidden: 0 } : foldRows(duePayees, wide ? payeesFirstOnDesk : payeesFirst)
  const laterPayees = payees.filter((dues) => !duePayees.includes(dues))
  const payeesShown = [...duePayees, ...laterPayees]
  const fold = (dues: PayeeDues) => (
    <PayeeFold
      key={dues.key}
      dues={dues}
      due={dueOf(dues)}
      contacts={contacts}
      today={today}
      open={toggled[dues.key] ?? ((arrived || wide) && dueOf(dues).length > 0)}
      sendsFirst={!wide || dues === payeesShown[0]}
      onOpenChange={(open) => setToggled((current) => ({ ...current, [dues.key]: open }))}
      onPaid={onPaid}
    />
  )

  return (
    <section className="stack payables" aria-label="該付的錢" id="payables">
      <Link className={`button ${due.length > 0 || payoutsLeft > 0 ? 'button--primary' : 'button--secondary'} payables__pay`} to="/money/pay">
        {payoutsLeft > 0 ? `接著付，還有 ${payoutsLeft} 位沒轉` : '這次要付誰，一次轉完'}
      </Link>
      <Link className="payables__vendors" to="/money/vendors">
        <span>
          <strong>材料行月結對帳</strong>
          <span className="muted">照帳單一筆一筆勾，對完一次付</span>
        </span>
        <span className="chevron" aria-hidden="true">
          ›
        </span>
      </Link>
      {due.length > 0 ? (
        <>
          <h2 className="section-title">
            該付的錢{' '}
            <span className="muted">
              {due.length} 筆到付款日了，共 {formatMoney(sumOf(due))}
            </span>
          </h2>
          <ul className="group money-act">
            {(laterShown ? payeesShown : firstDuePayees).map(fold)}
            <MoreRows hidden={hiddenDue + laterPayees.length} open={laterShown} onToggle={() => setLaterShown(!laterShown)} unit={hiddenDue > 0 ? '位' : '位還沒到付款日'} />
          </ul>
        </>
      ) : (
        <MoneyFold title="應付款，還沒到付款日" count={payables.length} total={sumOf(payables)} open>
          <ul className="group">{laterPayees.map(fold)}</ul>
        </MoneyFold>
      )}
    </section>
  )
}

export default PayablesList
