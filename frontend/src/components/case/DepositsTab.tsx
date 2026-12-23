import { useCallback, useEffect, useState } from 'react'
import { deleteThenReload } from '../../lib/deleteThenReload.ts'
import ProposalDelete from '../ProposalDelete.tsx'
import { api, errorMessage } from '../../api/client.ts'
import type { Case, Deposit, DepositInput } from '../../api/types.ts'
import { depositExpenseDraft, depositPayees, depositTotals, depositWithheld } from '../../lib/deposits.ts'
import { formatMoney, parseMoney, todayInTaipei } from '../../lib/format.ts'
import { formatPlanDay } from '../../lib/plannedDates.ts'
import ErrorText from '../ErrorText.tsx'
import MoneyReading from '../MoneyReading.tsx'
import Money from '../Money.tsx'
import { ExpenseForm, type PayeeChoices } from './ExpensesTab.tsx'
import { useKeepTyping } from '../../lib/unsavedEdits.ts'

type Run = (action: () => Promise<unknown>) => Promise<boolean>

function DepositsTab({ caseData, onChanged }: { caseData: Case; onChanged: () => void }) {
  const [deposits, setDeposits] = useState<Deposit[]>([])
  const [loaded, setLoaded] = useState(false)
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(() => {
    api
      .listDeposits(caseData.id)
      .then((result) => {
        setDeposits(result)
        setLoaded(true)
      })
      .catch((failure) => setError(errorMessage(failure)))
  }, [caseData.id])

  useEffect(load, [load])

  const run: Run = async (action) => {
    try {
      await action()
      setError('')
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
      <ErrorText message={error} />
      <p className="hint">裝修保證金、房東押金等完工後要拿回來的錢，不算支出、不影響毛利。</p>
      {deposits.length > 0 && (
        <dl className="figure-list" aria-label="押金">
          <div>
            <dt>押金待退</dt>
            <dd>
              <Money amount={totals.outstanding} />
            </dd>
          </div>
          {totals.withheld > 0 && (
            <div>
              <dt>退還時被扣</dt>
              <dd>
                <Money amount={totals.withheld} />
              </dd>
            </div>
          )}
        </dl>
      )}
      {caseData.acceptedAt && totals.missingRefundDateCount > 0 && (
        <p className="notice notice--warning">已驗收，{totals.missingRefundDateCount} 筆押金還沒填預計退還日，補上才會提醒你去要。</p>
      )}
      {adding ? (
        <DepositForm
          submitLabel="儲存"
          onCancel={() => setAdding(false)}
          onSubmit={async (input) => {
            const saved = await run(() => api.createDeposit(caseData.id, input))
            if (saved) {
              setAdding(false)
            }
            return saved
          }}
        />
      ) : (
        <button type="button" className="button button--primary button--block" onClick={() => setAdding(true)}>
          記一筆押金
        </button>
      )}
      {loaded && deposits.length === 0 && !adding && <p className="empty">還沒有押金。付了管委會裝修保證金時記一筆，填預計退還日，到期沒退會在首頁提醒你。</p>}
      {deposits.length > 0 && (
        <ul className="group">
          {deposits.map((deposit) => (
            <DepositRow key={deposit.id} caseId={caseData.id} deposit={deposit} run={run} />
          ))}
        </ul>
      )}
    </section>
  )
}

const depositPayeeChoices: PayeeChoices = { options: [], tradeOf: () => undefined, contacts: [], onAliasAdded: () => {} }

function DepositRow({ caseId, deposit, run }: { caseId: number; deposit: Deposit; run: Run }) {
  const [editing, setEditing] = useState(false)
  const [refunding, setRefunding] = useState(false)
  const [expensing, setExpensing] = useState(false)
  const [offeringExpense, setOfferingExpense] = useState(false)
  const withheld = depositWithheld(deposit)
  const canExpense = withheld > 0 && deposit.expenseId === null
  const showOffer = offeringExpense && canExpense && !expensing && !refunding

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
          submitLabel="儲存"
          onCancel={() => setEditing(false)}
          onSubmit={async (input) => {
            const saved = await run(() => api.updateDeposit(deposit.id, input))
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
    <li className="group__item">
      <div className="row">
        <span className="group__title">
          {deposit.payee}
          {deposit.overdue && (
            <>
              {' '}
              <span className="badge badge--overdue">到期未退</span>
            </>
          )}
          {deposit.refundedOn && (
            <>
              {' '}
              <span className="badge badge--paid">已退</span>
            </>
          )}
        </span>
        <Money amount={deposit.amount} />
      </div>
      <span className="muted">
        {formatPlanDay(deposit.paidOn)} 付
        {deposit.expectedRefundOn && !deposit.refundedOn && `，預計 ${formatPlanDay(deposit.expectedRefundOn)} 退`}
        {deposit.note && `，${deposit.note}`}
      </span>
      {deposit.refundedOn && (
        <p>
          {formatPlanDay(deposit.refundedOn)} 退回 <Money amount={deposit.refundedAmount} />
          {withheld > 0 && (
            <>
              ，被扣 <Money amount={withheld} />
            </>
          )}
          {deposit.expenseId !== null && (
            <>
              {' '}
              <span className="badge">已記成支出</span>
            </>
          )}
        </p>
      )}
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
              const saved = await run(() => api.createDepositExpense(deposit.id, input))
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
            const saved = await run(() => api.refundDeposit(deposit.id, { refundedOn, refundedAmount }))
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
      {!refunding && !expensing && (
        <div className="button-row">
          {canExpense && !showOffer && (
            <button type="button" className="button button--primary button--small" onClick={startExpense}>
              記成支出
            </button>
          )}
          {!deposit.refundedOn && (
            <button type="button" className="button button--primary button--small" onClick={() => setRefunding(true)}>
              標記已退
            </button>
          )}
          {deposit.refundedOn && (
            <button type="button" className="button button--quiet button--small" onClick={() => run(() => api.undoDepositRefund(deposit.id))}>
              取消已退
            </button>
          )}
          <button type="button" className="button button--quiet button--small" onClick={() => setEditing(true)}>
            編輯
          </button>
          <ProposalDelete
            label={`${deposit.payee} ${formatMoney(deposit.amount)}`}
            action="刪除"
            consequence={deposit.expenseId ? '已經記成支出的部分不會刪。' : ''}
            onDelete={deleteThenReload(run, () => api.deleteDeposit(deposit.id))}
          />
        </div>
      )}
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
  submitLabel: string
  onCancel: () => void
  onSubmit: (input: DepositInput) => Promise<boolean>
}

const emptyDeposit = (): DepositInput => ({ payee: depositPayees[0], amount: 0, paidOn: todayInTaipei(), expectedRefundOn: '', note: '' })

function DepositForm({ initial, minAmount = 1, submitLabel, onCancel, onSubmit }: FormProps) {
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
          {submitLabel}
        </button>
      </div>
    </form>
  )
}

export default DepositsTab
