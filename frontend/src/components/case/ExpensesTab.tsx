import MoneyField from '../MoneyField.tsx'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { deleteThenReload } from '../../lib/deleteThenReload.ts'
import { Link, useLocation, useNavigate } from 'react-router'
import type { Case, CaseProfit as Profit, CrewContact, Expense, ExpenseInput, LaborReceiptMark, TradeProfit } from '../../api/types.ts'
import { bareAmount } from '../../lib/cashBalance.ts'
import { caseLookbackPath } from '../../lib/caseLookbackPath.ts'
import { missingMaterialsText, profitTrades, tradeName } from '../../lib/caseProfit.ts'
import { payeeOptions, payeeTrade, type PayeeOption } from '../../lib/crews.ts'
import { advanceTotals, costExpenses, costVariance, costVarianceAnchor, expectedMargin, expectedPayOnError, expensePayable, finishedMargin, marginTitle, missingEstimateLabel, paidBatchOf, quotedMarginName, totalsByPayee, unfinishedMarginLabel, validPaidOn, withPercent, type CostVarianceRow, type PaidBatch } from '../../lib/expenses.ts'
import type { ExpensePrefill } from '../../lib/expensePrefill.ts'
import { formatNearDate, formatMoney, parseMoney, todayInTaipei } from '../../lib/format.ts'
import ActionBar from '../ActionBar.tsx'
import CaseProfit from '../CaseProfit.tsx'
import EmptySketch, { type SketchRow } from '../EmptySketch.tsx'
import ErrorText from '../ErrorText.tsx'
import LoadRetryNotice from '../LoadRetryNotice.tsx'
import { useLoaded, type Needed } from '../../lib/useLoaded.ts'
import { allLoaded, useWhenLoaded } from '../../lib/useWhenLoaded.ts'
import MoneyReading from '../MoneyReading.tsx'
import ExpectedPayOnField from '../ExpectedPayOnField.tsx'
import Money from '../Money.tsx'
import OpenedForm from '../OpenedForm.tsx'
import PaidOnField from '../PaidOnField.tsx'
import PayeeMatchHint from '../PayeeMatchHint.tsx'
import PaymentNotice from '../PaymentNotice.tsx'
import PhotoUploader from '../PhotoUploader.tsx'
import SavedLine from '../SavedLine.tsx'
import { useRowMenu } from '../useRowMenu.tsx'
import { glideTo } from '../../lib/reveal.ts'
import { laborReceiptPath, newLaborReceiptPath } from '../../lib/laborReceipts.ts'
import { inputInvoiceError, parseInputInvoiceNo, useInvoiceSetting } from '../../lib/receiptNo.ts'
import { useFieldError } from '../../lib/useFieldError.ts'
import { useKeepTyping } from '../../lib/unsavedEdits.ts'
import { useFreshLoad } from '../../lib/useFreshLoad.ts'
import { useSavedRow } from '../../lib/useSavedRow.ts'
import LookupNote from '../LookupNote.tsx'
import WithholdingHint from '../labor/WithholdingHint.tsx'
import PhotoViewer from '../present/PhotoViewer.tsx'
import { usePhotoViewing } from '../../lib/usePhotoViewing.ts'
import { viewerPhoto } from '../../lib/viewerPhoto.ts'
import ExpenseList from './ExpenseList.tsx'
import { sumExpenses } from '../../lib/expenseList.ts'
import PaidNotice from './PaidNotice.tsx'
import '../../styles/case-money.css'
import type { ExpenseDraft } from '../../lib/expenseDraft.ts'
import type { KeptForm } from '../../lib/keptForm.ts'
import { useWhenRecorded } from '../../lib/recorded.ts'
import { casePageApi } from '../../api/casePage.ts'
import { expensesApi } from '../../api/expenses.ts'
import { photoUrl, thumbUrl } from '../../api/fileUrls.ts'
import { errorMessage } from '../../api/request.ts'
import { netReceived } from '../../lib/refundText.ts'

type Props = { caseData: Case; onChanged: () => void; prefill?: ExpensePrefill }

type Run = (action: () => Promise<unknown>) => Promise<boolean>

const sampleRows: SketchRow[] = [
  { name: '木作工資', detail: '工班款・3/12 已付', end: 'NT$ 45,000' },
  { name: '浴室壁磚', detail: '材料款・3/18 已付', end: 'NT$ 23,800' },
  { name: '五金把手', detail: '材料款・還沒付', end: 'NT$ 6,200' },
]

function ExpensesTab({ caseData, onChanged, prefill }: Props) {
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [loaded, setLoaded] = useState(false)
  const [adding, setAdding] = useState(Boolean(prefill))
  const [profit, setProfit] = useState<Profit | null>(null)
  const contactsInfo = useLoaded('crew-contacts', casePageApi.listCrewContacts)
  const contacts = contactsInfo.value ?? []
  const [error, setError] = useState('')
  const [justPaid, setJustPaid] = useState<{ expense: Expense; paidOn: string } | null>(null)
  const [notice, setNotice] = useState<PaidBatch | null>(null)
  const viewing = usePhotoViewing()
  const savedRow = useSavedRow(
    'expense',
    expenses.map(({ id }) => id),
  )

  const showFailure = (failure: unknown) => setError(errorMessage(failure))
  const { load: loadExpenses } = useFreshLoad(
    caseData.id,
    () => casePageApi.listExpenses(caseData.id),
    (result) => {
      setExpenses(result)
      setLoaded(true)
    },
    showFailure,
  )
  const { load: loadProfit, changed: profitChanged } = useFreshLoad(caseData.id, () => casePageApi.getCaseProfit(caseData.id), (loadedProfit) => setProfit(loadedProfit?.trades ? loadedProfit : null), showFailure)

  function load() {
    void loadExpenses()
    void loadProfit()
  }
  useWhenRecorded(caseData.id, load)

  const seen = useCallback(
    (seenProfit: Profit | null) => {
      setProfit(seenProfit)
      profitChanged()
      onChanged()
    },
    [onChanged, profitChanged],
  )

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

  async function pay(expense: Expense, paidOn: string): Promise<boolean> {
    const paid = await run(() => expensesApi.updateExpense(expense.id, { ...expense, paid: true, paidOn }))
    if (paid) {
      setNotice(null)
      setJustPaid({ expense, paidOn })
    }
    return paid
  }

  async function undoPay(expense: Expense): Promise<boolean> {
    const undone = await run(() => expensesApi.updateExpense(expense.id, expense))
    if (undone) {
      setJustPaid(null)
    }
    return undone
  }

  const { contractTotal } = caseData.summary
  const paidTotal = netReceived(caseData.summary)
  const refunded = caseData.summary.refundedTotal ?? 0
  const contractTax = caseData.summary.contractTax ?? 0
  const costs = costExpenses(expenses)
  const advances = advanceTotals(expenses)
  const expenseTotal = costs.reduce((sum, e) => sum + e.amount, 0)
  const unpaidTotal = expenses.filter((e) => !e.paid).reduce((sum, e) => sum + e.amount, 0)
  const completed = Boolean(caseData.acceptedAt || caseData.archivedAt)
  const payees = totalsByPayee(expenses)
  const payeeChoices: PayeeChoices = {
    options: payeeOptions(contacts, payees.map((p) => p.payee)),
    tradeOf: (payee, trade) => payeeTrade(contacts, payee, trade),
    needs: [contactsInfo],
    contacts,
    onAliasAdded: (updated) => contactsInfo.set(contacts.map((contact) => (contact.id === updated.id ? updated : contact))),
  }
  const receipts = expenses.flatMap((expense) => expense.photoIds.map((id, index) => viewerPhoto(id, receiptName(expense, index), `${expense.payee} ${formatMoney(expense.amount)}`)))
  const viewed = receipts.findIndex(({ item }) => item.photoId === viewing.viewed)
  const trades = completed && profit && costs.length > 0 ? profitTrades(profit) : []

  const figures = (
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
      {completed && <FinishedMargins revenue={contractTotal - contractTax} spent={expenseTotal} profit={profit} />}
    </dl>
  )

  return (
    <section className="stack">
      <ErrorText message={error} reveal />
      {profit && !completed ? (
        <CaseProfit caseId={caseData.id} profit={profit} spending={{ spent: expenseTotal, unpaidCost: sumExpenses(costs.filter(({ paid }) => !paid)), unpaid: unpaidTotal }} onSeen={seen}>
          {figures}
        </CaseProfit>
      ) : (
        figures
      )}
      {completed && profit && <UnrecordedCosts profit={profit} />}
      {completed && profit && (
        <Link className="button button--secondary button--block" to={caseLookbackPath(caseData.id)}>
          結案檢討：哪個工種報少了
        </Link>
      )}
      {advances.unbilled > 0 && (
        <Link className="money-reminder" to={`/cases/${caseData.id}?tab=payments`}>
          <span>
            代墊款 {advances.unbilledCount} 筆 <Money amount={advances.unbilled} /> 還沒向業主請款
          </span>
          <span className="chevron" aria-hidden="true">
            ›
          </span>
        </Link>
      )}
      {adding && (
        <OpenedForm label="記一筆支出">
          <ExpenseForm
            caseId={caseData.id}
            initial={prefill && { ...emptyInput(), ...prefill }}
            payees={payeeChoices}
            submitLabel="記下支出"
            onCancel={() => setAdding(false)}
            onSubmit={async (input) => {
              const saved = await run(async () => savedRow.mark((await expensesApi.createExpense(caseData.id, input)).id, '已記下'))
              if (saved) {
                setAdding(false)
              }
              return saved
            }}
          />
        </OpenedForm>
      )}
      {trades.length > 0 && <TradeCostVariance trades={trades} />}
      {loaded && expenses.length === 0 && !adding && <EmptySketch title="還沒有支出" rows={sampleRows} />}
      {notice && <PaymentNotice batch={notice} title={`已付給${notice.payee}，傳付款通知`} doneLabel="先不用" onDone={() => setNotice(null)} />}
      {expenses.length > 0 && (
        <ExpenseList
          expenses={expenses}
          isSaved={(id) => savedRow.textOf(id) !== ''}
          renderRow={(expense) => (
            <ExpenseRow key={expense.id} anchor={savedRow.anchorOf(expense.id)} savedText={savedRow.textOf(expense.id)} caseId={caseData.id} withLaborReceipt={!caseData.sample} expense={expense} payees={payeeChoices} run={run} onPay={(paidOn) => pay(expense, paidOn)} onView={viewing.open} />
          )}
        />
      )}
      {justPaid && (
        <PaidNotice
          key={justPaid.expense.id}
          {...justPaid}
          onUndo={() => undoPay(justPaid.expense)}
          onNotify={() => {
            setNotice(paidBatchOf([expensePayable(caseData.name, justPaid.expense)], justPaid.paidOn))
            setJustPaid(null)
          }}
          onClose={() => setJustPaid(null)}
        />
      )}
      {viewed >= 0 && <PhotoViewer photos={receipts} start={viewed} photoSrc={photoUrl} onClose={viewing.close} />}
      {!adding && (
        <ActionBar>
          <button type="button" className="button button--primary" onClick={() => setAdding(true)}>
            記一筆支出
          </button>
        </ActionBar>
      )}
    </section>
  )
}

function FinishedMargins({ revenue, spent, profit }: { revenue: number; spent: number; profit: Profit | null }) {
  const estimatedCost = (profit?.trades ?? []).reduce((sum, trade) => sum + trade.estimatedCost, 0)
  const missing = (profit?.trades ?? []).some((trade) => trade.missingCost > 0)
  const estimate = expectedMargin(revenue, estimatedCost, missing)
  const { complete, margin } = finishedMargin(revenue, { ...profit, expenseTotal: spent })
  return (
    <>
      <div>
        <dt>{estimate ? marginTitle(quotedMarginName, estimate) : quotedMarginName}</dt>
        <dd>{estimate ? <Money amount={estimate.amount} /> : <span className="muted">{missingEstimateLabel}</span>}</dd>
      </div>
      <div className="figure-list__total">
        <dt>{complete ? withPercent('實際毛利', margin) : unfinishedMarginLabel}</dt>
        <dd>
          {!complete && '約 '}
          <Money amount={margin.amount} />
        </dd>
      </div>
    </>
  )
}

function UnrecordedCosts({ profit }: { profit: Profit }) {
  const sum = (pick: (trade: TradeProfit) => number) => profit.trades.reduce((total, trade) => total + pick(trade), 0)
  const missing = sum((trade) => trade.missingCost)
  const waiting = sum((trade) => trade.pendingClaims + trade.agreedLeft)
  const materials = missingMaterialsText(profit)
  const unrecorded = profit.unrecordedTrades ?? []
  return (
    <>
      {materials && <p className="notice notice--warning">{materials}。</p>}
      {unrecorded.length > 0 && <p className="notice notice--warning">{unrecorded.map(tradeName).join('、')}還沒記支出，先照報價成本算。</p>}
      {missing > 0 && <p className="hint">報價還有 {missing} 項沒填成本。</p>}
      {waiting > 0 && (
        <p className="hint">
          師傅請款待核對或談好還沒請款的 <Money amount={waiting} />，已經先從毛利扣掉。
        </p>
      )}
    </>
  )
}

function VarianceCells({ row }: { row: CostVarianceRow }) {
  const uncosted = row.estimatedCost === 0 && row.missingCost > 0
  return (
    <>
      <td className="num">{uncosted ? <span className="muted">沒填成本</span> : bareAmount(row.estimatedCost)}</td>
      <td className="num">{bareAmount(row.spent)}</td>
      <td className={`num${row.over ? ' text-danger' : ''}`}>
        {uncosted || row.waiting ? (
          <span className="muted">{uncosted ? '—' : '還沒記齊'}</span>
        ) : (
          <>
            {row.difference > 0 ? '超支 ' : row.difference < 0 ? '省 ' : ''}
            {bareAmount(Math.abs(row.difference))}
          </>
        )}
      </td>
    </>
  )
}

function TradeCostVariance({ trades }: { trades: TradeProfit[] }) {
  const { rows, total } = costVariance(trades)
  const section = useRef<HTMLElement>(null)
  const targeted = useLocation().hash === `#${costVarianceAnchor}`

  useEffect(() => {
    if (targeted) {
      glideTo(section.current, { block: 'start' })
    }
  }, [targeted])

  return (
    <section ref={section} id={costVarianceAnchor} className="stack cost-variance" aria-label="各工種預估成本對照">
      <h2 className="section-title">
        各工種預估成本對照 <span className="muted">已完工，單位 NT$</span>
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

const emptyInput = (): ExpenseInput => ({ spentOn: todayInTaipei(), payee: '', trade: '', amount: 0, note: '', paid: true, paidOn: todayInTaipei(), photoIds: [], reimbursable: false, expectedPayOn: '', invoiceNo: '' })

export type PayeeChoices = {
  options: PayeeOption[]
  tradeOf: (payee: string, trade: string) => string | undefined
  needs?: Needed[]
  contacts: CrewContact[]
  onAliasAdded: (contact: CrewContact) => void
  suggested?: string[]
}

type ExpenseField = 'amount' | 'payee' | 'spentOn' | 'invoiceNo'

const missingLabels: Record<Exclude<ExpenseField, 'invoiceNo'>, string> = { amount: '還缺金額', payee: '還缺付給誰', spentOn: '還缺日期' }

const missingErrors: typeof missingLabels = { amount: '請填付了多少', payee: '請點一個對象，或直接打名稱', spentOn: '請選日期' }

type FormProps = {
  caseId: number
  initial?: ExpenseInput
  billed?: boolean
  payees: PayeeChoices
  submitLabel: string
  onSubmit: (input: ExpenseInput) => Promise<boolean>
  onCancel?: () => void
  kept?: KeptForm<ExpenseDraft>
}

export function ExpenseForm({ caseId, initial, billed = false, payees, submitLabel, onSubmit, onCancel, kept }: FormProps) {
  const [input, setInput] = useState<ExpenseInput>(kept?.initial?.input ?? initial ?? emptyInput())
  const [amount, setAmount] = useState(kept?.initial?.amount ?? (initial?.amount ? String(initial.amount) : ''))
  const [busy, setBusy] = useState(false)
  const [photosPending, setPhotosPending] = useState(kept?.waiting ?? 0)
  const [invoiceNo, setInvoiceNo] = useState(kept?.initial?.invoiceNo ?? initial?.invoiceNo ?? '')
  const fields = useFieldError<ExpenseField>()
  const invoices = useInvoiceSetting()
  const showInvoiceNo = invoices.issuesInvoices || Boolean(initial?.invoiceNo)
  const set = (patch: Partial<ExpenseInput>) => setInput((current) => ({ ...current, ...patch }))
  const [tradePending, setTradePending] = useState(kept?.initial?.tradePending ?? false)
  const parsed = parseMoney(amount)
  const validAmount = parsed !== null && parsed > 0 ? parsed : null

  const missing = !kept ? null : validAmount === null ? 'amount' : input.payee.trim() === '' ? 'payee' : input.spentOn === '' ? 'spentOn' : null
  const complete = (photosPending === 0 || kept) && validAmount !== null && input.payee.trim() !== '' && input.spentOn !== '' && (input.paid || expectedPayOnError(input.expectedPayOn, input.spentOn) === '')

  function pickPayee(payee: string) {
    fields.clear('payee')
    const trade = payees.tradeOf(payee, input.trade)
    setTradePending(!trade && input.trade.trim() === '')
    set(trade ? { payee, trade } : { payee })
  }

  const submission = useWhenLoaded(tradePending && !kept ? (payees.needs ?? []) : [], () => void store())
  const handling = busy || submission.waiting

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (missing) {
      fields.fail(missing, missingErrors[missing])
    } else if (parseInputInvoiceNo(invoiceNo) === null) {
      fields.fail('invoiceNo', inputInvoiceError)
    } else if (!handling) {
      submission.start()
    }
  }

  async function store(): Promise<boolean> {
    const parsedInvoiceNo = parseInputInvoiceNo(invoiceNo)
    if (parsedInvoiceNo === null) {
      fields.fail('invoiceNo', inputInvoiceError)
      return false
    }
    if (!complete || validAmount === null) {
      return false
    }
    const trade = (tradePending && payees.tradeOf(input.payee, input.trade)) || input.trade
    setBusy(true)
    const saved = await onSubmit({ ...input, trade, amount: validAmount, invoiceNo: parsedInvoiceNo })
    setBusy(false)
    return saved
  }

  const { form } = useKeepTyping({
    value: kept ? null : [input, amount, invoiceNo],
    what: ['支出', input.payee.trim()].filter(Boolean).join(' '),
    save: async () => !handling && (!tradePending || allLoaded(payees.needs ?? [])) && store(),
  })

  useEffect(() => kept?.keep({ input, amount, invoiceNo, tradePending }, photosPending), [kept, input, amount, invoiceNo, tradePending, photosPending])

  const dateField = (
    <label className="field">
      <span>日期</span>
      <input className="input" type="date" value={input.spentOn} {...fields.control('spentOn')} onChange={(e) => set({ spentOn: e.target.value })} />
    </label>
  )
  const { ref: amountRef, ...amountControl } = fields.control('amount')
  const amountField = (
    <MoneyField
      label="金額（NT$）"
      placeholder="例：45000"
      value={amount}
      disabled={billed}
      inputRef={amountRef}
      {...amountControl}
      onChange={(text) => {
        fields.clear('amount')
        setAmount(text)
      }}
    >
      {amount.trim() === '' && <ErrorText id={fields.errorId('amount')} message={fields.message('amount')} />}
    </MoneyField>
  )
  const noteField = (
    <label className="field">
      <span>備註（選填）</span>
      <input className="input" placeholder="例：配管工資、第二批磁磚" value={input.note} onChange={(e) => set({ note: e.target.value })} />
    </label>
  )
  const details = (
    <>
      {!showInvoiceNo && <LookupNote need={invoices} loading="正在載入發票設定…" failed="工作室設定沒載入，不確定要不要填進項發票號碼。" />}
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
    </>
  )

  return (
    <form ref={form} className="card stack" onSubmit={handleSubmit}>
      {kept ? (
        amountField
      ) : (
        <div className="grid-2">
          {dateField}
          {amountField}
        </div>
      )}
      <MoneyReading text={amount} explained />
      <div className="grid-2">
        <label className="field">
          <span>付給誰</span>
          <input className="input" list="expense-payees" placeholder="例：阿明、冠軍建材" value={input.payee} {...fields.control('payee')} onChange={(e) => pickPayee(e.target.value)} />
        </label>
        <label className="field">
          <span>工種（選填）</span>
          <input className="input" placeholder="例：水電" value={input.trade} onChange={(e) => {
            setTradePending(false)
            set({ trade: e.target.value })
          }} />
        </label>
      </div>
      <ErrorText id={fields.errorId('payee')} message={fields.message('payee')} />
      <PayeeMatchHint contacts={payees.contacts} payee={input.payee} onUseName={pickPayee} onAliasAdded={payees.onAliasAdded} />
      <datalist id="expense-payees">
        {payees.options.map((option) => (
          <option key={option.value} value={option.value} label={option.label || undefined} />
        ))}
      </datalist>
      {payees.suggested && payees.suggested.length > 0 && input.payee.trim() === '' && (
        <div className="chip-row" role="group" aria-label="常付的對象">
          {payees.suggested.map((payee) => (
            <button key={payee} type="button" className="chip-link" onClick={() => pickPayee(payee)}>
              {payee}
            </button>
          ))}
        </div>
      )}
      {!kept && noteField}
      <div className="field">
        <span>收據／發票（選填）</span>
        <PhotoUploader caseId={caseId} photoIds={input.photoIds} onChange={(change) => setInput((current) => ({ ...current, photoIds: change(current.photoIds) }))} addLabel="拍收據或發票" alt="收據照片" onPendingChange={setPhotosPending} {...kept?.photos} />
      </div>
      {kept ? (
        <details className="quick-more" open={fields.message('invoiceNo') !== '' || fields.message('spentOn') !== '' || undefined}>
          <summary>更多（日期、備註、代墊、還沒付）</summary>
          <div className="stack">
            {dateField}
            {noteField}
            {details}
          </div>
        </details>
      ) : (
        details
      )}
      <ErrorText message={amount.trim() !== '' && validAmount === null ? '金額請填大於 0 的整數' : ''} />
      <ErrorText message={input.paid ? '' : expectedPayOnError(input.expectedPayOn, input.spentOn)} />
      {submission.failed && (
        <LoadRetryNotice text="師傅通訊錄沒載入，不知道這位是哪個工種，所以還沒儲存。" onRetry={submission.start} skipLabel="照樣儲存" onSkip={submission.skip} />
      )}
      <div className="button-row button-row--split">
        {onCancel && (
          <button type="button" className="button button--secondary" onClick={onCancel}>
            取消
          </button>
        )}
        <button type="submit" className={`button ${missing ? 'button--secondary' : 'button--primary'}`} aria-busy={handling} disabled={handling || !(complete || missing)}>
          {missing ? missingLabels[missing] : handling && !kept ? '處理中…' : submitLabel}
        </button>
      </div>
    </form>
  )
}

function receiptName({ payee }: Expense, index: number): string {
  return `${payee} 收據 ${index + 1}`
}

type RowProps = { caseId: number; withLaborReceipt: boolean; expense: Expense; payees: PayeeChoices; run: Run; anchor: string; savedText: string; onPay: (paidOn: string) => Promise<boolean>; onView: (photoId: number) => void }

function ExpenseRow({ caseId, withLaborReceipt, expense, payees, run, anchor, savedText, onPay, onView }: RowProps) {
  const [editing, setEditing] = useState(false)
  const [paidOn, setPaidOn] = useState<string | null>(null)
  const [paying, setPaying] = useState(false)
  const navigate = useNavigate()
  const receiptMark = withLaborReceipt ? expense.laborReceipt : undefined
  const openReceipt = ({ id }: LaborReceiptMark) => navigate(id ? laborReceiptPath(id) : newLaborReceiptPath(expense.id), { state: { from: `/cases/${caseId}?tab=expenses` } })
  const subject = `${expense.payee} ${formatMoney(expense.amount)}`
  const { menu, confirm } = useRowMenu({
    subject,
    bare: true,
    actions: [...(expense.paid ? [] : [{ label: '選付款日', onSelect: () => setPaidOn(todayInTaipei()) }]), ...(receiptMark ? [{ label: receiptMark.id ? '看勞務報酬單' : '開勞務報酬單', onSelect: () => void openReceipt(receiptMark) }] : []), { label: '編輯', onSelect: () => setEditing(true) }],
    remove:
      expense.advanceId === null
        ? {
            label: subject,
            consequence: '如果是從師傅請款記進來的，那筆請款會變回待處理。',
            onDelete: deleteThenReload(run, () => expensesApi.deleteExpense(expense.id)),
          }
        : undefined,
  })

  async function pay(on: string) {
    setPaying(true)
    if (!(await onPay(on))) {
      setPaying(false)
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
            const saved = await run(() => expensesApi.updateExpense(expense.id, input))
            if (saved) {
              setEditing(false)
            }
            return saved
          }}
        />
      </li>
    )
  }

  const [receipt] = expense.photoIds
  return (
    <li id={anchor} className="group__item saved-row expense-row">
      <SavedLine text={savedText} />
      <div className="expense-row__line">
        <span className="expense-row__main">
          <span className="group__title">{[expense.payee, expense.trade].filter(Boolean).join('・')}</span>
          {expense.note && <span className="expense-row__note">{expense.note}</span>}
          <span className="muted">
            {formatNearDate(expense.spentOn)}
            {expense.paid && expense.paidOn && expense.paidOn !== expense.spentOn && `，${formatNearDate(expense.paidOn)} 付款`}
            {!expense.paid && expense.expectedPayOn && `，預計 ${formatNearDate(expense.expectedPayOn)} 付款`}
            {expense.invoiceNo && `，發票 ${expense.invoiceNo}`}
            {receiptMark?.id ? (receiptMark.returned ? '，勞報單已簽回' : '，勞報單還沒簽回') : ''}
          </span>
          {expense.reimbursable && <span className="muted">{expense.advanceId !== null ? '代墊・已請款' : '代墊・未請款'}</span>}
        </span>
        {receipt !== undefined && (
          <button type="button" className="expense-row__receipt" aria-label={`看收據：${subject}`} onClick={() => onView(receipt)}>
            <img src={thumbUrl(photoUrl(receipt))} alt="" loading="lazy" />
            {expense.photoIds.length > 1 && <span aria-hidden="true">{expense.photoIds.length} 張</span>}
          </button>
        )}
        <span className="expense-row__aside">
          <Money amount={expense.amount} />
          {!expense.paid && paidOn === null && (
            <button type="button" className="button button--secondary button--small" aria-label={`標記已付：${subject}`} disabled={paying} onClick={() => void pay(todayInTaipei())}>
              標記已付
            </button>
          )}
        </span>
        {menu}
      </div>
      {withLaborReceipt && <WithholdingHint items={[expense]} short />}
      {!expense.paid && paidOn !== null && (
        <div className="stack">
          <PaidOnField value={paidOn} onChange={setPaidOn} />
          <div className="button-row button-row--split">
            <button type="button" className="button button--secondary" onClick={() => setPaidOn(null)}>
              取消
            </button>
            <button type="button" className="button button--primary" disabled={paying || !validPaidOn(paidOn)} onClick={() => void pay(paidOn)}>
              確定已付
            </button>
          </div>
        </div>
      )}
      {confirm}
    </li>
  )
}

export default ExpensesTab
