import { useCallback, useEffect, useRef, useState, type ComponentProps } from 'react'
import { deleteThenReload } from '../../lib/deleteThenReload.ts'
import { Link, useLocation, useNavigate } from 'react-router'
import type { Case, CaseProfit as Profit, CrewContact, Expense, LaborReceiptMark, TradeProfit } from '../../api/types.ts'
import { bareAmount } from '../../lib/cashBalance.ts'
import { caseLookbackPath } from '../../lib/caseLookbackPath.ts'
import { missingMaterialsText, profitTrades, tradeName } from '../../lib/caseProfit.ts'
import { payeeOptions, payeeTrade } from '../../lib/crews.ts'
import { advanceTotals, costExpenses, costsToCome, costVariance, costVarianceAnchor, expectedMargin, expensePayable, finishedMargin, marginTitle, missingEstimateLabel, paidBatchOf, quotedMarginName, totalsByPayee, unfinishedMarginLabel, validPaidOn, withPercent, type CostVarianceRow, type PaidBatch } from '../../lib/expenses.ts'
import type { ExpensePrefill } from '../../lib/expensePrefill.ts'
import { formatNearDate, formatMoney, todayInTaipei } from '../../lib/format.ts'
import ActionBar from '../ActionBar.tsx'
import CaseProfit from '../CaseProfit.tsx'
import EmptySketch, { type SketchRow } from '../EmptySketch.tsx'
import ErrorText from '../ErrorText.tsx'
import { useLoaded, type Loaded } from '../../lib/useLoaded.ts'
import Money from '../Money.tsx'
import OpenedForm from '../OpenedForm.tsx'
import PaidOnField from '../PaidOnField.tsx'
import PaymentNotice from '../PaymentNotice.tsx'
import SavedLine from '../SavedLine.tsx'
import { useRowMenu } from '../useRowMenu.tsx'
import { glideTo } from '../../lib/reveal.ts'
import { laborReceiptPath, newLaborReceiptPath } from '../../lib/laborReceipts.ts'
import { useFreshLoad } from '../../lib/useFreshLoad.ts'
import { useSendOnce } from '../../lib/sendOnce.ts'
import { useSavedRow } from '../../lib/useSavedRow.ts'
import WithholdingHint from '../labor/WithholdingHint.tsx'
import PhotoViewer from '../present/PhotoViewer.tsx'
import { usePhotoViewing } from '../../lib/usePhotoViewing.ts'
import { viewerPhoto } from '../../lib/viewerPhoto.ts'
import ExpenseForm from './ExpenseForm.tsx'
import ExpenseList from './ExpenseList.tsx'
import { sumExpenses } from '../../lib/expenseList.ts'
import PaidNotice from './PaidNotice.tsx'
import '../../styles/case-money.css'
import { emptyExpense } from '../../lib/expenseDraft.ts'
import { useUsualPayees, type PayeeChoices } from '../../lib/useUsualPayees.ts'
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
  const { sendOnce, closeForm } = useSendOnce(load)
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
  const payees = totalsByPayee(expenses).map(({ payee }) => payee)
  const payeeChoices: PayeeChoices = {
    options: payeeOptions(contacts, payees),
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
          <NewExpenseForm
            caseId={caseData.id}
            initial={prefill && { ...emptyExpense(), ...prefill }}
            contacts={contactsInfo}
            inCase={payees}
            submitLabel="記下支出"
            onCancel={() => {
              setAdding(false)
              closeForm()
            }}
            onSubmit={async (input) => {
              const saved = await run(async () => savedRow.mark((await sendOnce((key) => expensesApi.createExpense(caseData.id, input, key))).id, '已記下'))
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
  const { complete, margin, waiting } = finishedMargin(revenue, { ...profit, expenseTotal: spent })
  return (
    <>
      <div>
        <dt>{estimate ? marginTitle(quotedMarginName, estimate) : quotedMarginName}</dt>
        <dd>{estimate ? <Money amount={estimate.amount} /> : <span className="muted">{missingEstimateLabel}</span>}</dd>
      </div>
      {waiting > 0 && (
        <div>
          <dt>{costsToCome}</dt>
          <dd>
            <Money amount={waiting} />
          </dd>
        </div>
      )}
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

type NewExpenseFormProps = Omit<ComponentProps<typeof ExpenseForm>, 'payees'> & { contacts: Loaded<CrewContact[]>; inCase: string[] }

function NewExpenseForm({ contacts, inCase, initial, ...form }: NewExpenseFormProps) {
  const { suggested, ...payees } = useUsualPayees({ caseId: form.caseId, day: todayInTaipei(), contacts, inCase })
  return <ExpenseForm {...form} initial={initial} payees={initial?.payee ? payees : { ...payees, suggested }} />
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
