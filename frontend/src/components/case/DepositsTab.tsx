import { useState } from 'react'
import { deleteThenReload } from '../../lib/deleteThenReload.ts'
import type { Case, Deposit, DepositInput } from '../../api/types.ts'
import { depositExpenseDraft, depositPayees, depositTotals, depositWithheld } from '../../lib/deposits.ts'
import { formatMoney, formatNearDate, parseMoney, todayInTaipei } from '../../lib/format.ts'
import ActionBar from '../ActionBar.tsx'
import EmptySketch, { type SketchRow } from '../EmptySketch.tsx'
import ErrorText from '../ErrorText.tsx'
import MoneyReading from '../MoneyReading.tsx'
import Money from '../Money.tsx'
import OpenedForm from '../OpenedForm.tsx'
import SavedLine from '../SavedLine.tsx'
import { useRowMenu } from '../useRowMenu.tsx'
import ExpenseForm from './ExpenseForm.tsx'
import type { PayeeChoices } from '../../lib/useUsualPayees.ts'
import { useKeepTyping } from '../../lib/unsavedEdits.ts'
import { useFreshLoad } from '../../lib/useFreshLoad.ts'
import { useSendOnce } from '../../lib/sendOnce.ts'
import { useSavedRow } from '../../lib/useSavedRow.ts'
import '../../styles/case-money.css'
import { casePageApi } from '../../api/casePage.ts'
import { expensesApi } from '../../api/expenses.ts'
import { errorMessage } from '../../api/request.ts'

type Run = (action: () => Promise<unknown>) => Promise<boolean>

const sampleRows: SketchRow[] = [
  { name: '裝修保證金', detail: '付給管委會・5/20 前退回', end: 'NT$ 50,000', done: false },
  { name: '電梯保護押金', detail: '4/2 已退回', end: 'NT$ 10,000', done: true },
]

function DepositsTab({ caseData, onChanged }: { caseData: Case; onChanged: () => void }) {
  const [deposits, setDeposits] = useState<Deposit[]>([])
  const [loaded, setLoaded] = useState(false)
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState('')
  const savedRow = useSavedRow(
    'deposit',
    deposits.map(({ id }) => id),
  )

  const { load } = useFreshLoad(
    caseData.id,
    () => casePageApi.listDeposits(caseData.id),
    (result) => {
      setDeposits(result)
      setLoaded(true)
    },
    (failure) => setError(errorMessage(failure)),
  )
  const { sendOnce, closeForm } = useSendOnce(load)

  const run: Run = async (action) => {
    setError('')
    try {
      await action()
      load()
      onChanged()
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    }
  }

  const totals = depositTotals(deposits)

  return (
    <section className="stack">
      <ErrorText message={error} reveal />
      {deposits.length > 0 && (
        <p className="payment-story deposit-total" role="group" aria-label="押金">
          <span>{totals.outstandingCount > 0 ? '還沒拿回' : '都拿回了'}</span>
          <Money className="payment-story__received" amount={totals.outstanding} />
          {totals.withheld > 0 && (
            <span className="muted">
              退還時被扣 <Money amount={totals.withheld} />
            </span>
          )}
        </p>
      )}
      {caseData.acceptedAt && totals.missingRefundDateCount > 0 && (
        <p className="notice notice--warning">已驗收，{totals.missingRefundDateCount} 筆押金還沒填預計退還日，補上才會提醒你去要。</p>
      )}
      {adding && (
        <OpenedForm label="記一筆押金">
          <DepositForm
            onCancel={() => {
              setAdding(false)
              closeForm()
            }}
            onSubmit={async (input) => {
              const saved = await run(async () => savedRow.mark((await sendOnce((key) => expensesApi.createDeposit(caseData.id, input, key))).id, '已記下'))
              if (saved) {
                setAdding(false)
              }
              return saved
            }}
          />
        </OpenedForm>
      )}
      {loaded && deposits.length === 0 && !adding && <EmptySketch title="還沒有押金" rows={sampleRows} />}
      {deposits.length > 0 && (
        <ul className="group">
          {[...deposits].sort((a, b) => Number(Boolean(a.refundedOn)) - Number(Boolean(b.refundedOn))).map((deposit) => (
            <DepositRow key={deposit.id} anchor={savedRow.anchorOf(deposit.id)} savedText={savedRow.textOf(deposit.id)} caseId={caseData.id} deposit={deposit} run={run} />
          ))}
        </ul>
      )}
      {!adding && (
        <ActionBar>
          <button type="button" className="button button--primary" onClick={() => setAdding(true)}>
            記一筆押金
          </button>
        </ActionBar>
      )}
    </section>
  )
}

const depositPayeeChoices: PayeeChoices = { options: [], tradeOf: () => undefined, contacts: [], onAliasAdded: () => {} }

type RowProps = { caseId: number; deposit: Deposit; run: Run; anchor: string; savedText: string }

function DepositRow({ caseId, deposit, run, anchor, savedText }: RowProps) {
  const [editing, setEditing] = useState(false)
  const [refunding, setRefunding] = useState(false)
  const [expensing, setExpensing] = useState(false)
  const [offeringExpense, setOfferingExpense] = useState(false)
  const withheld = depositWithheld(deposit)
  const canExpense = withheld > 0 && deposit.expenseId === null
  const showOffer = offeringExpense && canExpense && !expensing && !refunding

  const hasFoot = !refunding && !expensing && (!deposit.refundedOn || (canExpense && !showOffer))
  const { menu, confirm } = useRowMenu({
    subject: `${deposit.payee} ${formatMoney(deposit.amount)}`,
    bare: true,
    actions: [
      ...(deposit.refundedOn ? [{ label: '取消已退', onSelect: () => void run(() => expensesApi.undoDepositRefund(deposit.id)) }] : []),
      { label: '編輯', onSelect: () => setEditing(true) },
    ],
    remove: {
      label: `${deposit.payee} ${formatMoney(deposit.amount)}`,
      consequence: deposit.expenseId ? '已經記成支出的部分不會刪。' : '',
      onDelete: deleteThenReload(run, () => expensesApi.deleteDeposit(deposit.id)),
    },
  })

  function startExpense() {
    setOfferingExpense(false)
    setExpensing(true)
  }

  if (editing) {
    return (
      <li className="group__item">
        <DepositForm
          initial={deposit}
          minAmount={deposit.refundedOn ? deposit.refundedAmount : 1}
          onCancel={() => setEditing(false)}
          onSubmit={async (input) => {
            const saved = await run(() => expensesApi.updateDeposit(deposit.id, input))
            if (saved) {
              setEditing(false)
            }
            return saved
          }}
        />
      </li>
    )
  }

  return (
    <li id={anchor} className="group__item saved-row expense-row">
      <SavedLine text={savedText} />
      <div className="expense-row__line">
        <span className="expense-row__main">
          <span className="group__title">{deposit.payee}</span>
          {deposit.note && <span className="expense-row__note">{deposit.note}</span>}
          <span className="muted">
            {formatNearDate(deposit.paidOn)} 付
            {deposit.expectedRefundOn && !deposit.refundedOn && `，預計 ${formatNearDate(deposit.expectedRefundOn)} 退`}
          </span>
          {deposit.overdue && <strong className="text-danger">到期未退</strong>}
          {deposit.refundedOn && (
            <span>
              {formatNearDate(deposit.refundedOn)} 退回 <Money amount={deposit.refundedAmount} />
              {withheld > 0 && (
                <>
                  ，被扣 <Money amount={withheld} />
                </>
              )}
            </span>
          )}
          {deposit.expenseId !== null && <span className="muted">已記成支出</span>}
        </span>
        <span className="expense-row__aside">
          <Money amount={deposit.amount} />
          {deposit.refundedOn && <span className="badge badge--paid">已退</span>}
          {hasFoot && (
            <button type="button" className="button button--secondary button--small" onClick={canExpense ? startExpense : () => setRefunding(true)}>
              {canExpense ? '記成支出' : '標記已退'}
            </button>
          )}
        </span>
        {!refunding && !expensing && menu}
      </div>
      {expensing && (
        <>
          <p className="hint">會算進這案的成本與毛利。</p>
          <ExpenseForm
            caseId={caseId}
            initial={depositExpenseDraft(deposit)}
            payees={depositPayeeChoices}
            submitLabel="記成支出"
            onCancel={() => setExpensing(false)}
            onSubmit={async (input) => {
              const saved = await run(() => expensesApi.createDepositExpense(deposit.id, input))
              if (saved) {
                setExpensing(false)
              }
              return saved
            }}
          />
        </>
      )}
      {refunding && (
        <RefundForm
          deposit={deposit}
          onCancel={() => setRefunding(false)}
          onSubmit={async (refundedOn, refundedAmount) => {
            const saved = await run(() => expensesApi.refundDeposit(deposit.id, { refundedOn, refundedAmount }))
            if (saved) {
              setRefunding(false)
              setOfferingExpense(refundedAmount < deposit.amount)
            }
            return saved
          }}
        />
      )}
      {showOffer && (
        <div className="notice stack" role="status" aria-label="押金被扣提示">
          <span>被扣 {formatMoney(withheld)}，記成支出？</span>
          <div className="button-row">
            <button type="button" className="button button--primary button--small" onClick={startExpense}>
              記成支出
            </button>
            <button type="button" className="button button--quiet button--small" onClick={() => setOfferingExpense(false)}>
              不用
            </button>
          </div>
        </div>
      )}
      {confirm}
    </li>
  )
}

type RefundProps = { deposit: Deposit; onCancel: () => void; onSubmit: (refundedOn: string, refundedAmount: number) => Promise<boolean> }

function RefundForm({ deposit, onCancel, onSubmit }: RefundProps) {
  const today = todayInTaipei()
  const [refundedOn, setRefundedOn] = useState(today < deposit.paidOn ? deposit.paidOn : today)
  const [amount, setAmount] = useState(String(deposit.amount))
  const [busy, setBusy] = useState(false)
  const parsed = parseMoney(amount)
  const validAmount = parsed !== null && parsed >= 0 && parsed <= deposit.amount ? parsed : null
  const validDate = refundedOn !== '' && refundedOn >= deposit.paidOn && refundedOn <= today

  async function store(): Promise<boolean> {
    if (validAmount === null || !validDate) {
      return false
    }
    setBusy(true)
    const saved = await onSubmit(refundedOn, validAmount)
    setBusy(false)
    return saved
  }

  const { form, submit } = useKeepTyping({ value: [refundedOn, amount], what: `${deposit.payee}退還的押金`, save: store })

  return (
    <form ref={form} className="stack" onSubmit={submit} aria-label="押金退還">
      <div className="grid-2">
        <label className="field">
          <span>退還日</span>
          <input className="input" type="date" min={deposit.paidOn} max={today} value={refundedOn} onChange={(e) => setRefundedOn(e.target.value)} />
        </label>
        <label className="field">
          <span>實退金額（NT$）</span>
          <input className="input" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </label>
      </div>
      <MoneyReading text={amount} explained />
      {validAmount !== null && validAmount < deposit.amount && (
        <p className="hint">
          少退 <Money amount={deposit.amount - validAmount} />（例如被扣清潔費或修繕費）
        </p>
      )}
      <ErrorText message={amount.trim() !== '' && validAmount === null ? '實退金額請填 0 到押金金額之間的整數' : ''} />
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" onClick={onCancel}>
          取消
        </button>
        <button type="submit" className="button button--primary" disabled={busy || validAmount === null || !validDate}>
          確定已退
        </button>
      </div>
    </form>
  )
}

type FormProps = {
  initial?: DepositInput
  minAmount?: number
  onCancel: () => void
  onSubmit: (input: DepositInput) => Promise<boolean>
}

const emptyDeposit = (): DepositInput => ({ payee: depositPayees[0], amount: 0, paidOn: todayInTaipei(), expectedRefundOn: '', note: '' })

function DepositForm({ initial, minAmount = 1, onCancel, onSubmit }: FormProps) {
  const start = initial ?? emptyDeposit()
  const [input, setInput] = useState<DepositInput>({ payee: start.payee, amount: start.amount, paidOn: start.paidOn, expectedRefundOn: start.expectedRefundOn, note: start.note })
  const [other, setOther] = useState(!depositPayees.some((p) => p === start.payee))
  const [amount, setAmount] = useState(start.amount ? String(start.amount) : '')
  const [busy, setBusy] = useState(false)
  const set = (patch: Partial<DepositInput>) => setInput((current) => ({ ...current, ...patch }))
  const parsed = parseMoney(amount)
  const validAmount = parsed !== null && parsed >= minAmount ? parsed : null
  const refundBeforePaid = input.expectedRefundOn !== '' && input.expectedRefundOn < input.paidOn

  async function store(): Promise<boolean> {
    if (validAmount === null) {
      return false
    }
    setBusy(true)
    const saved = await onSubmit({ ...input, amount: validAmount })
    setBusy(false)
    return saved
  }

  const { form, submit } = useKeepTyping({ value: [input, amount], what: input.payee ? `付給${input.payee}的押金` : '押金', save: store })

  return (
    <form ref={form} className="card stack" onSubmit={submit}>
      <fieldset className="field">
        <legend>付給誰</legend>
        <div className="chip-row">
          {depositPayees.map((payee) => (
            <button
              key={payee}
              type="button"
              className={`chip-link${!other && input.payee === payee ? ' chip-link--active' : ''}`}
              aria-pressed={!other && input.payee === payee}
              onClick={() => {
                setOther(false)
                set({ payee })
              }}
            >
              {payee}
            </button>
          ))}
          <button
            type="button"
            className={`chip-link${other ? ' chip-link--active' : ''}`}
            aria-pressed={other}
            onClick={() => {
              setOther(true)
              set({ payee: '' })
            }}
          >
            其他
          </button>
        </div>
      </fieldset>
      {other && (
        <label className="field">
          <span>對象名稱</span>
          <input className="input" placeholder="例：停車場、社區保全" value={input.payee} onChange={(e) => set({ payee: e.target.value })} />
        </label>
      )}
      <div className="grid-2">
        <label className="field">
          <span>金額（NT$）</span>
          <input className="input" inputMode="numeric" placeholder="例：30000" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </label>
        <label className="field">
          <span>付款日</span>
          <input className="input" type="date" value={input.paidOn} onChange={(e) => set({ paidOn: e.target.value })} />
        </label>
      </div>
      <MoneyReading text={amount} explained />
      <label className="field">
        <span>預計退還日（選填）</span>
        <input className="input" type="date" min={input.paidOn} value={input.expectedRefundOn} onChange={(e) => set({ expectedRefundOn: e.target.value })} />
        <span className="hint">過了這天還沒退會提醒你</span>
      </label>
      <label className="field">
        <span>備註（選填）</span>
        <input className="input" placeholder="例：裝修保證金，完工驗收後退" value={input.note} onChange={(e) => set({ note: e.target.value })} />
      </label>
      <ErrorText message={amount.trim() !== '' && validAmount === null ? (minAmount > 1 ? '金額不能少於已退回的金額' : '金額請填大於 0 的整數') : ''} />
      <ErrorText message={refundBeforePaid ? '預計退還日不能早於付款日' : ''} />
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" onClick={onCancel}>
          取消
        </button>
        <button type="submit" className="button button--primary" disabled={busy || validAmount === null || !input.payee.trim() || !input.paidOn || refundBeforePaid}>
          儲存
        </button>
      </div>
    </form>
  )
}

export default DepositsTab
