import MoneyField from '../MoneyField.tsx'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { deleteThenReload } from '../../lib/deleteThenReload.ts'
import ProposalDelete from '../ProposalDelete.tsx'
import { Link, useLocation } from 'react-router'
import { api, errorMessage, photoUrl, thumbUrl } from '../../api/client.ts'
import type { Case, ChangeOrder, CrewContact, Expense, ExpenseInput, Quote } from '../../api/types.ts'
import { payeeOptions, payeeTrade, type PayeeOption } from '../../lib/crews.ts'
import { advanceTotals, budgetByTrade, caseMargins, costExpenses, costVariance, costVarianceAnchor, estimatedCost, expectedPayOnError, expensePayable, paidBatchOf, totalsByPayee, validPaidOn, type CostVarianceRow, type PaidBatch, type TradeBudget } from '../../lib/expenses.ts'
import type { ExpensePrefill } from '../../lib/expensePrefill.ts'
import { netReceived } from '../../lib/settlement.ts'
import { formatDate, formatMoney, parseMoney, todayInTaipei } from '../../lib/format.ts'
import CaseMarginRows from '../CaseMarginRows.tsx'
import ErrorText from '../ErrorText.tsx'
import MoneyReading from '../MoneyReading.tsx'
import ExpectedPayOnField from '../ExpectedPayOnField.tsx'
import Money from '../Money.tsx'
import PaidOnField from '../PaidOnField.tsx'
import PayeeMatchHint from '../PayeeMatchHint.tsx'
import PaymentNotice from '../PaymentNotice.tsx'
import PhotoUploader from '../PhotoUploader.tsx'
import { scrollBehavior } from '../../lib/reveal.ts'
import { inputInvoiceError, parseInputInvoiceNo, useIssuesInvoices } from '../../lib/receiptNo.ts'
import { useFieldError } from '../../lib/useFieldError.ts'

type Props = { caseData: Case; onChanged: () => void; prefill?: ExpensePrefill }

type Run = (action: () => Promise<unknown>) => Promise<boolean>

function ExpensesTab({ caseData, onChanged, prefill }: Props) {
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [loaded, setLoaded] = useState(false)
  const [adding, setAdding] = useState(Boolean(prefill))
  const [quotes, setQuotes] = useState<Quote[]>([])
  const [changeOrders, setChangeOrders] = useState<ChangeOrder[]>([])
  const [contacts, setContacts] = useState<CrewContact[]>([])
  const [error, setError] = useState('')

  useEffect(() => {
    api
      .listQuotes(caseData.id)
      .then(setQuotes)
      .catch(() => setQuotes([]))
    api
      .listChangeOrders(caseData.id)
      .then(setChangeOrders)
      .catch(() => setChangeOrders([]))
    api
      .listCrewContacts()
      .then(setContacts)
      .catch(() => setContacts([]))
  }, [caseData.id])

  const load = useCallback(() => {
    api
      .listExpenses(caseData.id)
      .then((result) => {
        setExpenses(result)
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

  const { contractTotal } = caseData.summary
  const paidTotal = netReceived(caseData.summary)
  const refunded = caseData.summary.refundedTotal ?? 0
  const contractTax = caseData.summary.contractTax ?? 0
  const costs = costExpenses(expenses)
  const advances = advanceTotals(expenses)
  const expenseTotal = costs.reduce((sum, e) => sum + e.amount, 0)
  const unpaidTotal = expenses.filter((e) => !e.paid).reduce((sum, e) => sum + e.amount, 0)
  const estimate = estimatedCost(quotes, changeOrders)
  const margins = caseMargins(contractTotal - contractTax, estimate.cost, expenseTotal, Boolean(caseData.acceptedAt || caseData.archivedAt))
  const payees = totalsByPayee(expenses)
  const payeeChoices: PayeeChoices = {
    options: payeeOptions(contacts, payees.map((p) => p.payee)),
    tradeOf: (payee, trade) => payeeTrade(contacts, payee, trade),
    contacts,
    onAliasAdded: (updated) => setContacts((current) => current.map((contact) => (contact.id === updated.id ? updated : contact))),
  }
  const trades = costs.length > 0 ? budgetByTrade(quotes, changeOrders, costs) : []

  return (
    <section className="stack">
      <ErrorText message={error} />
      <p className="hint">只有你看得到；勾「代墊」的款項請款時才會列給業主（不含收據照片）。</p>
      <dl className="figure-list" aria-label="收支">
        <div>
          <dt>{contractTax > 0 ? '合約金額（含稅）' : '合約金額'}</dt>
          <dd>
            <Money amount={contractTotal} />
            {contractTax > 0 && (
              <span className="muted">
                {' '}
                毛利以未稅 <Money amount={contractTotal - contractTax} /> 計算
              </span>
            )}
          </dd>
        </div>
        <div>
          <dt>{refunded > 0 ? '業主已付（扣掉已退）' : '業主已付'}</dt>
          <dd>
            <Money amount={paidTotal} />
          </dd>
        </div>
        {(caseData.summary.designPaidTotal ?? 0) > 0 && (
          <div>
            <dt>另收設計費</dt>
            <dd>
              <Money amount={caseData.summary.designPaidTotal ?? 0} />
            </dd>
          </div>
        )}
        <div>
          <dt>支出合計</dt>
          <dd>
            <Money amount={expenseTotal} />
          </dd>
        </div>
        {unpaidTotal > 0 && (
          <div>
            <dt>其中還沒付</dt>
            <dd>
              <Money amount={unpaidTotal} />
            </dd>
          </div>
        )}
        {advances.total > 0 && (
          <div>
            <dt>代墊款（不算成本）</dt>
            <dd>
              <Money amount={advances.total} />
            </dd>
          </div>
        )}
        <CaseMarginRows margins={margins} />
      </dl>
      {margins.estimate && estimate.missingCost > 0 && <p className="hint">報價還有 {estimate.missingCost} 項沒填成本，實際毛利會比預估低。</p>}
      {advances.unbilled > 0 && (
        <p className="notice notice--warning" role="status">
          還有 {advances.unbilledCount} 筆代墊款 <Money amount={advances.unbilled} /> 沒向業主請款。{' '}
          <Link to={`/cases/${caseData.id}?tab=payments`}>到「業主請款」請款</Link>
        </p>
      )}
      {adding ? (
        <ExpenseForm
          caseId={caseData.id}
          initial={prefill && { ...emptyInput(), ...prefill }}
          payees={payeeChoices}
          submitLabel="記下支出"
          onCancel={() => setAdding(false)}
          onSubmit={async (input) => {
            if (await run(() => api.createExpense(caseData.id, input))) {
              setAdding(false)
            }
          }}
        />
      ) : (
        <button type="button" className="button button--secondary button--block" onClick={() => setAdding(true)}>
          ＋ 記一筆支出
        </button>
      )}
      {trades.length > 0 && (margins.completed ? <TradeCostVariance trades={trades} /> : <TradeBudgets trades={trades} />)}
      {payees.length > 1 && (
        <section className="stack" aria-label="依對象小計">
          <h2 className="section-title">依對象小計</h2>
          <ul className="group">
            {payees.map((p) => (
              <li key={p.payee} className="group__link">
                <span className="group__main">
                  <span className="group__title">{p.payee}</span>
                  <span className="muted">{p.count} 筆</span>
                </span>
                <span className="group__aside">
                  <Money amount={p.total} />
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {loaded && expenses.length === 0 && !adding && <p className="empty">還沒有支出紀錄。付工班款、材料款時順手記一筆，完工就知道賺多少。</p>}
      {expenses.length > 0 && (
        <ul className="group" aria-label="支出明細">
          {expenses.map((expense) => (
            <ExpenseRow key={expense.id} caseData={caseData} expense={expense} payees={payeeChoices} run={run} />
          ))}
        </ul>
      )}
    </section>
  )
}

function VarianceCells({ row }: { row: CostVarianceRow }) {
  const uncosted = row.estimatedCost === 0 && row.missingCost > 0
  return (
    <>
      <td className="num">{uncosted ? <span className="muted">沒填成本</span> : <Money amount={row.estimatedCost} />}</td>
      <td className="num">
        <Money amount={row.spent} />
      </td>
      <td className={`num${row.over ? ' text-danger' : ''}`}>
        {uncosted ? (
          <span className="muted">—</span>
        ) : (
          <>
            {row.difference > 0 ? '超支 ' : row.difference < 0 ? '省 ' : ''}
            <Money amount={Math.abs(row.difference)} />
          </>
        )}
      </td>
    </>
  )
}

function TradeCostVariance({ trades }: { trades: TradeBudget[] }) {
  const { rows, total } = costVariance(trades)
  const section = useRef<HTMLElement>(null)
  const targeted = useLocation().hash === `#${costVarianceAnchor}`

  useEffect(() => {
    if (targeted) {
      section.current?.scrollIntoView?.({ block: 'start', behavior: scrollBehavior() })
    }
  }, [targeted])

  return (
    <section ref={section} id={costVarianceAnchor} className="stack cost-variance" aria-label="各工種預估成本對照">
      <h2 className="section-title">
        各工種預估成本對照 <span className="muted">已完工：報價成本對照實際支出</span>
      </h2>
      <table className="report-table">
        <thead>
          <tr>
            <th>工種</th>
            <th className="num">預估成本</th>
            <th className="num">實際支出</th>
            <th className="num">差額</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.trade}>
              <td>
                {row.trade}
                {row.missingCost > 0 && row.estimatedCost > 0 && <span className="report-table__sub">{row.missingCost} 項沒填成本</span>}
              </td>
              <VarianceCells row={row} />
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th>合計</th>
            <VarianceCells row={total} />
          </tr>
        </tfoot>
      </table>
      {total.missingCost > 0 && <p className="hint">有 {total.missingCost} 項報價沒填成本，那幾個工種的差額只供參考，不標紅。</p>}
    </section>
  )
}

function TradeBudgets({ trades }: { trades: TradeBudget[] }) {
  return (
    <section className="stack" aria-label="各工種預算">
      <h2 className="section-title">
        各工種預算 <span className="muted">報價加已簽變更單，對照已記支出</span>
      </h2>
      <ul className="group">
        {trades.map((t) => (
          <li key={t.trade} className="group__link">
            <span className="group__main">
              <span className="group__title">{t.trade}</span>
              <span className="muted">
                報價 <Money amount={t.budget} />
                {t.estimatedCost > 0 && (
                  <>
                    ，預估成本 <Money amount={t.estimatedCost} />
                  </>
                )}
                ，已支出 <Money amount={t.spent} />
              </span>
              {t.estimatedCost > 0 && t.missingCost === 0 && t.spent > t.estimatedCost && (
                <span className="text-danger">
                  比預估成本多 <Money amount={t.spent - t.estimatedCost} />
                </span>
              )}
            </span>
            <span className="group__aside trade-budget__left">
              {t.remaining < 0 ? (
                <span className="badge badge--overdue">
                  超支{' '}
                  <Money amount={-t.remaining} />
                </span>
              ) : (
                <>
                  剩{' '}
                  <Money amount={t.remaining} />
                </>
              )}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

const emptyInput = (): ExpenseInput => ({ spentOn: todayInTaipei(), payee: '', trade: '', amount: 0, note: '', paid: true, paidOn: todayInTaipei(), photoIds: [], reimbursable: false, expectedPayOn: '', invoiceNo: '' })

export type PayeeChoices = {
  options: PayeeOption[]
  tradeOf: (payee: string, trade: string) => string | undefined
  contacts: CrewContact[]
  onAliasAdded: (contact: CrewContact) => void
}

type FormProps = {
  caseId: number
  initial?: ExpenseInput
  billed?: boolean
  payees: PayeeChoices
  submitLabel: string
  onSubmit: (input: ExpenseInput) => Promise<void>
  onCancel: () => void
}

export function ExpenseForm({ caseId, initial, billed = false, payees, submitLabel, onSubmit, onCancel }: FormProps) {
  const [input, setInput] = useState<ExpenseInput>(initial ?? emptyInput())
  const [amount, setAmount] = useState(initial?.amount ? String(initial.amount) : '')
  const [busy, setBusy] = useState(false)
  const [photosPending, setPhotosPending] = useState(0)
  const [invoiceNo, setInvoiceNo] = useState(initial?.invoiceNo ?? '')
  const fields = useFieldError<'invoiceNo'>()
  const showInvoiceNo = useIssuesInvoices() || Boolean(initial?.invoiceNo)
  const set = (patch: Partial<ExpenseInput>) => setInput((current) => ({ ...current, ...patch }))
  const parsed = parseMoney(amount)
  const validAmount = parsed !== null && parsed > 0 ? parsed : null

  function pickPayee(payee: string) {
    const trade = payees.tradeOf(payee, input.trade)
    set(trade ? { payee, trade } : { payee })
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (validAmount === null) {
      return
    }
    const parsedInvoiceNo = parseInputInvoiceNo(invoiceNo)
    if (parsedInvoiceNo === null) {
      fields.fail('invoiceNo', inputInvoiceError)
      return
    }
    setBusy(true)
    await onSubmit({ ...input, amount: validAmount, invoiceNo: parsedInvoiceNo })
    setBusy(false)
  }

  return (
    <form className="card stack" onSubmit={handleSubmit}>
      <div className="grid-2">
        <label className="field">
          <span>日期</span>
          <input className="input" type="date" value={input.spentOn} onChange={(e) => set({ spentOn: e.target.value })} />
        </label>
        <MoneyField label="金額（NT$）" placeholder="例：45000" value={amount} disabled={billed} onChange={setAmount} />
      </div>
      <MoneyReading text={amount} explained />
      <div className="grid-2">
        <label className="field">
          <span>付給誰</span>
          <input className="input" list="expense-payees" placeholder="例：阿明、冠軍建材" value={input.payee} onChange={(e) => pickPayee(e.target.value)} />
        </label>
        <label className="field">
          <span>工種（選填）</span>
          <input className="input" placeholder="例：水電" value={input.trade} onChange={(e) => set({ trade: e.target.value })} />
        </label>
      </div>
      <PayeeMatchHint contacts={payees.contacts} payee={input.payee} onUseName={pickPayee} onAliasAdded={payees.onAliasAdded} />
      <datalist id="expense-payees">
        {payees.options.map((option) => (
          <option key={option.value} value={option.value} label={option.label || undefined} />
        ))}
      </datalist>
      <label className="field">
        <span>備註（選填）</span>
        <input className="input" placeholder="例：配管工資、第二批磁磚" value={input.note} onChange={(e) => set({ note: e.target.value })} />
      </label>
      <div className="field">
        <span>收據／發票（選填）</span>
        <PhotoUploader caseId={caseId} photoIds={input.photoIds} onChange={(change) => setInput((current) => ({ ...current, photoIds: change(current.photoIds) }))} addLabel="拍收據或發票" alt="收據照片" onPendingChange={setPhotosPending} />
      </div>
      {showInvoiceNo && (
        <label className="field">
          <span>進項發票號碼（選填）</span>
          <input
            className="input"
            placeholder="例：AB-12345678"
            maxLength={30}
            autoCapitalize="characters"
            value={invoiceNo}
            {...fields.control('invoiceNo')}
            onChange={(e) => {
              setInvoiceNo(e.target.value)
              fields.clear('invoiceNo')
            }}
            onBlur={() => setInvoiceNo((current) => parseInputInvoiceNo(current) || current)}
          />
          <ErrorText id={fields.errorId('invoiceNo')} message={fields.message('invoiceNo')} />
          <span className="hint">開工作室統編的發票才填（2 個英文字母加 8 個數字）</span>
        </label>
      )}
      <label className="checkbox">
        <input type="checkbox" checked={input.reimbursable} disabled={billed} onChange={(e) => set({ reimbursable: e.target.checked })} />
        代墊（幫業主買的家電、自選材料，向業主請款）
      </label>
      {input.reimbursable && (
        <p className="hint">
          {billed
            ? '這筆已向業主請款，金額不能改；要改請先到收款刪除那筆代墊款請款。'
            : '代墊款不算進成本與毛利。請款時業主會看到日期、對象、備註與金額，看不到收據照片。'}
        </p>
      )}
      <label className="checkbox">
        <input type="checkbox" checked={!input.paid} onChange={(e) => set(e.target.checked ? { paid: false, paidOn: '' } : { paid: true, paidOn: todayInTaipei(), expectedPayOn: '' })} />
        還沒付（師傅請款了但還沒匯，記成應付）
      </label>
      {!input.paid && <ExpectedPayOnField value={input.expectedPayOn} spentOn={input.spentOn} onChange={(expectedPayOn) => set({ expectedPayOn })} />}
      {input.paid && (
        <label className="field">
          <span>付款日</span>
          <input className="input" type="date" max={todayInTaipei()} value={input.paidOn} onChange={(e) => set({ paidOn: e.target.value })} />
          <span className="hint">月報依這天計算</span>
        </label>
      )}
      <ErrorText message={amount.trim() !== '' && validAmount === null ? '金額請填大於 0 的整數' : ''} />
      <ErrorText message={input.paid ? '' : expectedPayOnError(input.expectedPayOn, input.spentOn)} />
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" onClick={onCancel}>
          取消
        </button>
        <button type="submit" className="button button--primary" disabled={busy || photosPending > 0 || validAmount === null || !input.payee.trim() || !input.spentOn || (!input.paid && expectedPayOnError(input.expectedPayOn, input.spentOn) !== '')}>
          {submitLabel}
        </button>
      </div>
    </form>
  )
}

function ExpenseRow({ caseData, expense, payees, run }: { caseData: Case; expense: Expense; payees: PayeeChoices; run: Run }) {
  const [editing, setEditing] = useState(false)
  const [notice, setNotice] = useState<PaidBatch | null>(null)
  const [paidOn, setPaidOn] = useState<string | null>(null)
  const caseId = caseData.id

  async function markPaid(on: string) {
    if (await run(() => api.updateExpense(expense.id, { ...expense, paid: true, paidOn: on }))) {
      setPaidOn(null)
      setNotice(paidBatchOf([expensePayable(caseData.name, expense)], on))
    }
  }

  if (editing) {
    return (
      <li className="group__item">
        <ExpenseForm
          caseId={caseId}
          initial={expense}
          billed={expense.advanceId !== null}
          payees={payees}
          submitLabel="儲存"
          onCancel={() => setEditing(false)}
          onSubmit={async (input) => {
            if (await run(() => api.updateExpense(expense.id, input))) {
              setEditing(false)
            }
          }}
        />
      </li>
    )
  }

  return (
    <li className="group__item">
      <div className="row">
        <span className="group__title">
          {[expense.payee, expense.trade].filter(Boolean).join('・')}
          {!expense.paid && (
            <>
              {' '}
              <span className="badge badge--warning">未付</span>
            </>
          )}
          {expense.reimbursable && (
            <>
              {' '}
              <span className="badge">{expense.advanceId !== null ? '代墊・已請款' : '代墊・未請款'}</span>
            </>
          )}
        </span>
        <Money amount={expense.amount} />
      </div>
      <span className="muted">
        {formatDate(expense.spentOn)}
        {expense.paid && expense.paidOn && expense.paidOn !== expense.spentOn && `，${formatDate(expense.paidOn)} 付款`}
        {!expense.paid && expense.expectedPayOn && `，預計 ${formatDate(expense.expectedPayOn)} 付款`}
        {expense.note && `，${expense.note}`}
        {expense.invoiceNo && `，發票 ${expense.invoiceNo}`}
      </span>
      {expense.photoIds.length > 0 && (
        <div className="photo-grid">
          {expense.photoIds.map((id, index) => (
            <a key={id} href={photoUrl(id)} target="_blank" rel="noreferrer">
              <img src={thumbUrl(photoUrl(id))} alt={`${expense.payee} 收據 ${index + 1}`} loading="lazy" />
            </a>
          ))}
        </div>
      )}
      {!expense.paid && paidOn !== null && (
        <div className="stack">
          <PaidOnField value={paidOn} onChange={setPaidOn} />
          <div className="button-row button-row--split">
            <button type="button" className="button button--secondary" onClick={() => setPaidOn(null)}>
              取消
            </button>
            <button type="button" className="button button--primary" disabled={!validPaidOn(paidOn)} onClick={() => markPaid(paidOn)}>
              確定已付
            </button>
          </div>
        </div>
      )}
      <div className="button-row">
        {!expense.paid && paidOn === null && (
          <button type="button" className="button button--primary button--small" onClick={() => setPaidOn(todayInTaipei())}>
            標記已付
          </button>
        )}
        <button type="button" className="button button--quiet button--small" onClick={() => setEditing(true)}>
          編輯
        </button>
        {expense.advanceId === null && (
          <ProposalDelete
            label={`${expense.payee} ${formatMoney(expense.amount)}`}
            action="刪除"
            consequence="如果是從師傅請款記進來的，那筆請款會變回待處理。"
            onDelete={deleteThenReload(run, () => api.deleteExpense(expense.id))}
          />
        )}
      </div>
      {notice && <PaymentNotice batch={notice} title={`已付給${notice.payee}，傳付款通知讓師傅知道`} doneLabel="先不用" onDone={() => setNotice(null)} />}
    </li>
  )
}

export default ExpensesTab
