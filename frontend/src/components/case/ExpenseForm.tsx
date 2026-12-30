import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import type { ExpenseInput } from '../../api/types.ts'
import { crewClaimsAnchor } from '../../lib/casePlaces.ts'
import { claimPayee } from '../../lib/crewClaims.ts'
import { emptyExpense, expenseMoreMatters, expenseMoreSummary, type ExpenseDraft } from '../../lib/expenseDraft.ts'
import { expectedPayOnError } from '../../lib/expenses.ts'
import { parseMoney, todayInTaipei, unbrokenMoney } from '../../lib/format.ts'
import type { KeptForm } from '../../lib/keptForm.ts'
import { inputInvoiceError, parseInputInvoiceNo, useInvoiceSetting } from '../../lib/receiptNo.ts'
import { sameClaim } from '../../lib/openClaims.ts'
import { useKeepTyping } from '../../lib/unsavedEdits.ts'
import { useFieldError } from '../../lib/useFieldError.ts'
import type { PayeeChoices } from '../../lib/useUsualPayees.ts'
import { allLoaded, useWhenLoaded } from '../../lib/useWhenLoaded.ts'
import ErrorText from '../ErrorText.tsx'
import ExpectedPayOnField from '../ExpectedPayOnField.tsx'
import FieldsFold from '../FieldsFold.tsx'
import LoadRetryNotice from '../LoadRetryNotice.tsx'
import LookupNote from '../LookupNote.tsx'
import MoneyField from '../MoneyField.tsx'
import MoneyReading from '../MoneyReading.tsx'
import PayeeMatchHint from '../PayeeMatchHint.tsx'
import PhotoUploader from '../PhotoUploader.tsx'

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

function ExpenseForm({ caseId, initial, billed = false, payees, submitLabel, onSubmit, onCancel, kept }: FormProps) {
  const [input, setInput] = useState<ExpenseInput>(kept?.initial?.input ?? initial ?? emptyExpense())
  const [amount, setAmount] = useState(kept?.initial?.amount ?? (initial?.amount ? String(initial.amount) : ''))
  const [busy, setBusy] = useState(false)
  const [photosPending, setPhotosPending] = useState(kept?.waiting ?? 0)
  const [invoiceNo, setInvoiceNo] = useState(kept?.initial?.invoiceNo ?? initial?.invoiceNo ?? '')
  const fields = useFieldError<ExpenseField>()
  const invoices = useInvoiceSetting()
  const showInvoiceNo = invoices.issuesInvoices || Boolean(initial?.invoiceNo)
  const set = (patch: Partial<ExpenseInput>) => setInput((current) => ({ ...current, ...patch }))
  const [tradePending, setTradePending] = useState(kept?.initial?.tradePending ?? false)
  const [tradeOfPayee, setTradeOfPayee] = useState('')
  const [startsWithMore] = useState(() => expenseMoreMatters({ ...input, invoiceNo }))
  const parsed = parseMoney(amount)
  const validAmount = parsed !== null && parsed > 0 ? parsed : null

  const missing = validAmount === null ? 'amount' : input.payee.trim() === '' ? 'payee' : input.spentOn === '' ? 'spentOn' : null
  const payOnError = input.paid ? '' : expectedPayOnError(input.expectedPayOn, input.spentOn)
  const complete = (photosPending === 0 || kept) && !missing && payOnError === ''

  const claim = sameClaim(payees.claims ?? [], payees.contacts, input.payee, validAmount)

  function pickPayee(payee: string) {
    fields.clear('payee')
    const ownTrade = input.trade === tradeOfPayee ? '' : input.trade
    const trade = payees.tradeOf(payee, ownTrade) ?? ''
    setTradeOfPayee(trade)
    setTradePending(!trade && ownTrade.trim() === '')
    set({ payee, trade: trade || ownTrade })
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

  const { ref: amountRef, ...amountControl } = fields.control('amount')

  return (
    <form ref={form} className="card stack" onSubmit={handleSubmit}>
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
      <MoneyReading text={amount} explained />
      <ErrorText message={amount.trim() !== '' && validAmount === null ? '金額請填大於 0 的整數' : ''} />
      {billed && <p className="hint">這筆已向業主請款，金額不能改；要改請先到收款刪除那筆代墊款請款。</p>}
      <label className="field">
        <span>付給誰</span>
        <input className="input" list="expense-payees" placeholder="例：阿明、冠軍建材" value={input.payee} {...fields.control('payee')} onChange={(e) => pickPayee(e.target.value)} />
      </label>
      <ErrorText id={fields.errorId('payee')} message={fields.message('payee')} />
      <PayeeMatchHint contacts={payees.contacts} payee={input.payee} onUseName={pickPayee} onAliasAdded={payees.onAliasAdded} />
      <datalist id="expense-payees">
        {payees.options.map((option) => (
          <option key={option.value} value={option.value} label={option.label || undefined} />
        ))}
      </datalist>
      {payees.suggested && payees.suggested.length > 0 && (
        <div className="chip-row" role="group" aria-label="常付的對象">
          {payees.suggested.map((payee) => {
            const picked = input.payee.trim() === payee
            return (
              <button key={payee} type="button" className={`chip-link${picked ? ' chip-link--active' : ''}`} aria-pressed={picked} onClick={() => pickPayee(picked ? '' : payee)}>
                {payee}
              </button>
            )
          })}
        </div>
      )}
      <PhotoUploader
        caseId={caseId}
        photoIds={input.photoIds}
        onChange={(change) => setInput((current) => ({ ...current, photoIds: change(current.photoIds) }))}
        addLabel="拍收據或發票"
        alt="收據照片"
        onPendingChange={setPhotosPending}
        {...kept?.photos}
      />
      <FieldsFold
        title="更多"
        summary={expenseMoreSummary({ ...input, invoiceNo }, todayInTaipei())}
        matters={startsWithMore || (!kept && !showInvoiceNo && invoices.phase === 'failed')}
        mustShow={fields.message('invoiceNo') !== '' || fields.message('spentOn') !== '' || payOnError !== ''}
      >
        <div className="grid-2">
          <label className="field">
            <span>日期</span>
            <input className="input" type="date" value={input.spentOn} {...fields.control('spentOn')} onChange={(e) => set({ spentOn: e.target.value })} />
          </label>
          <label className="field">
            <span>工種（選填）</span>
            <input
              className="input"
              placeholder="例：水電"
              value={input.trade}
              onChange={(e) => {
                setTradePending(false)
                set({ trade: e.target.value })
              }}
            />
          </label>
        </div>
        <ErrorText id={fields.errorId('spentOn')} message={fields.message('spentOn')} />
        <label className="field">
          <span>備註（選填）</span>
          <input className="input" placeholder="例：配管工資、第二批磁磚" value={input.note} onChange={(e) => set({ note: e.target.value })} />
        </label>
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
        {input.reimbursable && !billed && (
          <p className="hint">代墊款不算進成本與毛利。請款時業主會看到日期、對象、備註與金額，看不到收據照片。</p>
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
        <ErrorText message={payOnError} />
      </FieldsFold>
      {claim && (
        <div className="notice notice--warning stack" role="status">
          <p>
            <strong>
              {claimPayee(claim)}請款 {unbrokenMoney(claim.amount)}
            </strong>
            {claim.status === 'pending' ? '還沒核對' : '已經記成支出'}，是同一筆就不要再記一次。
          </p>
          <Link className="button button--primary" to={`/cases/${caseId}?tab=expenses#${crewClaimsAnchor}`} replace onClick={onCancel}>
            {claim.status === 'pending' ? '去記那筆請款' : '看那筆請款'}
          </Link>
        </div>
      )}
      {submission.failed && (
        <LoadRetryNotice text="師傅通訊錄沒載入，不知道這位是哪個工種，所以還沒儲存。" onRetry={submission.start} skipLabel="照樣儲存" onSkip={submission.skip} />
      )}
      <div className="button-row button-row--split">
        {onCancel && (
          <button type="button" className="button button--secondary" onClick={onCancel}>
            取消
          </button>
        )}
        <button type="submit" className={`button ${missing || claim ? 'button--secondary' : 'button--primary'}`} aria-busy={handling} disabled={handling || !(complete || missing)}>
          {missing ? missingLabels[missing] : handling && !kept ? '處理中…' : claim ? <span><span className="no-break">不是同一筆，</span><wbr /><span className="no-break">{submitLabel}</span></span> : submitLabel}
        </button>
      </div>
    </form>
  )
}

export default ExpenseForm
