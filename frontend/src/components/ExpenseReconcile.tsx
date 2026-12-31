import { useEffect, useState, type ChangeEvent } from 'react'
import type { Case, ExpenseInput, ExpenseMatchCandidate, ExpenseMatchLine, ExpenseStatementMatch, StudioCosts } from '../api/types.ts'
import { payeeOptions, payeeTrade } from '../lib/crews.ts'
import { expenseCandidateNote, expenseCandidateTitle, expenseStatusLabels, statementCostDraft, statementExpenseInput } from '../lib/expenseStatement.ts'
import { decodeStatementFile } from '../lib/bankStatement.ts'
import { formatDate, formatMoney, todayInTaipei } from '../lib/format.ts'
import ExpenseForm from './case/ExpenseForm.tsx'
import type { PayeeChoices } from '../lib/useUsualPayees.ts'
import { listRealCases } from '../lib/realCases.ts'
import { useWhenRecorded } from '../lib/recorded.ts'
import { useLoaded } from '../lib/useLoaded.ts'
import ErrorText from './ErrorText.tsx'
import Money from './Money.tsx'
import StudioCostForm from './StudioCostForm.tsx'
import { useSendOnce } from '../lib/sendOnce.ts'
import { useKeepTyping } from '../lib/unsavedEdits.ts'
import { casePageApi } from '../api/casePage.ts'
import { reportsApi } from '../api/reports.ts'
import { expensesApi } from '../api/expenses.ts'
import { errorMessage } from '../api/request.ts'

const badgeClass: Record<ExpenseMatchLine['status'], string> = {
  recorded: 'badge badge--handled',
  possible: 'badge badge--warning',
  none: 'badge',
}

type Actions = {
  cases: Case[]
  payees: PayeeChoices
  onMarkPaid: (line: ExpenseMatchLine, candidate: ExpenseMatchCandidate) => Promise<void>
  onCreate: (line: ExpenseMatchLine, caseId: number, input: ExpenseInput, key: string) => Promise<void>
  onStudioCost: (line: ExpenseMatchLine, costs: StudioCosts) => Promise<void>
  onSameAsRecorded: (line: ExpenseMatchLine, candidate: ExpenseMatchCandidate) => void
}

function PossibleCandidate({ line, candidate, actions, onError }: { line: ExpenseMatchLine; candidate: ExpenseMatchCandidate; actions: Actions; onError: (message: string) => void }) {
  const [busy, setBusy] = useState(false)

  async function markPaid() {
    if (busy) {
      return
    }
    setBusy(true)
    onError('')
    try {
      await actions.onMarkPaid(line, candidate)
    } catch (failure) {
      onError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <li className="expense-match">
      <p className="expense-match__title">
        <strong>{expenseCandidateTitle(candidate)}</strong> <Money amount={candidate.amount} />
      </p>
      <p className="muted">{expenseCandidateNote(candidate)}</p>
      {candidate.paid ? (
        <button type="button" className="button button--secondary" onClick={() => actions.onSameAsRecorded(line, candidate)}>
          就是這筆，不用補記
        </button>
      ) : (
        <button type="button" className="button" disabled={busy} onClick={markPaid}>
          {busy ? '記錄中…' : `標記已付 ${formatMoney(candidate.amount)}`}
        </button>
      )}
    </li>
  )
}

const studioChoice = 'studio'

function AddExpense({ line, actions, onCancel }: { line: ExpenseMatchLine; actions: Actions; onCancel: () => void }) {
  const [caseId, setCaseId] = useState('')
  const [error, setError] = useState('')
  const { sendOnce } = useSendOnce()
  const chosen = actions.cases.find((c) => String(c.id) === caseId)

  return (
    <div className="stack">
      <label className="field">
        <span>記到哪裡</span>
        <select className="input" value={caseId} onChange={(e) => setCaseId(e.target.value)}>
          <option value="">選擇案件或工作室開銷</option>
          <option value={studioChoice}>工作室開銷（不算在案件）</option>
          {actions.cases.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      {caseId === studioChoice ? (
        <StudioCostForm edited={{ cost: null, draft: statementCostDraft(line) }} today={todayInTaipei()} onSaved={(costs) => void actions.onStudioCost(line, costs)} onCancel={onCancel} />
      ) : chosen ? (
        <ExpenseForm
          key={chosen.id}
          caseId={chosen.id}
          initial={statementExpenseInput(line)}
          payees={actions.payees}
          submitLabel="補記支出"
          onCancel={onCancel}
          onSubmit={async (input) => {
            setError('')
            try {
              await sendOnce((key) => actions.onCreate(line, chosen.id, input, key))
              return true
            } catch (failure) {
              setError(errorMessage(failure))
              return false
            }
          }}
        />
      ) : (
        <button type="button" className="button button--secondary" onClick={onCancel}>
          取消
        </button>
      )}
      <ErrorText message={error} />
    </div>
  )
}

function ExpenseLine({ line, done, actions }: { line: ExpenseMatchLine; done: string | undefined; actions: Actions }) {
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState('')
  const status = done ? 'recorded' : line.status

  return (
    <li className="card bank-line" aria-label={`${formatDate(line.date)} ${formatMoney(line.amount)}`}>
      <div className="bank-line__head">
        <span>
          {formatDate(line.date)} <Money amount={line.amount} />
        </span>
        <span className={badgeClass[status]}>{expenseStatusLabels[status]}</span>
      </div>
      <p className="bank-line__raw">
        第 {line.line} 行：{line.text}
      </p>
      {done ? (
        <p className="bank-line__done">✓ {done}</p>
      ) : line.recorded ? (
        <p className="muted">
          已記錄：{expenseCandidateTitle(line.recorded)}（{expenseCandidateNote(line.recorded)}）
        </p>
      ) : line.together ? (
        <div className="muted">
          已記錄，{line.together.length} 筆一起付：
          <ul className="expense-together">
            {line.together.map((candidate) => (
              <li key={candidate.id}>
                {expenseCandidateTitle(candidate)} <Money amount={candidate.amount} />
              </li>
            ))}
          </ul>
        </div>
      ) : adding ? (
        <AddExpense line={line} actions={actions} onCancel={() => setAdding(false)} />
      ) : (
        <>
          {line.contested && <p className="hint">摘要的名字對得上不只一位師傅，系統不會自動選，請看清楚是哪一筆。</p>}
          {line.possible.length > 0 && (
            <ul className="expense-matches" aria-label="可能是">
              {line.possible.map((candidate) => (
                <PossibleCandidate key={`${candidate.studioCostId ?? 'expense'}-${candidate.id}-${candidate.spentOn}`} line={line} candidate={candidate} actions={actions} onError={setError} />
              ))}
            </ul>
          )}
          <button type="button" className={line.possible.length > 0 ? 'button button--secondary' : 'button'} onClick={() => setAdding(true)}>
            {line.possible.length > 0 ? '都不是，補記支出' : `補記支出 ${formatMoney(line.amount)}`}
          </button>
          <ErrorText message={error} />
        </>
      )}
    </li>
  )
}

function Summary({ match }: { match: ExpenseStatementMatch }) {
  const count = (status: ExpenseMatchLine['status']) => match.lines.filter((l) => l.status === status).length
  return (
    <p className="muted" role="status">
      找到 {match.lines.length} 筆支出：已記錄 {count('recorded')}、可能是 {count('possible')}、沒記錄 {count('none')}
      {match.ignoredLines > 0 && `；略過 ${match.ignoredLines} 行存入、繳款退款或看不懂的列`}
    </p>
  )
}

function ExpenseReconcile() {
  const [text, setText] = useState('')
  const [match, setMatch] = useState<ExpenseStatementMatch | null>(null)
  const [matching, setMatching] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState<Record<number, string>>({})
  const [cases, setCases] = useState<Case[]>([])
  const contactsInfo = useLoaded('crew-contacts', casePageApi.listCrewContacts)
  const contacts = contactsInfo.value ?? []

  useEffect(() => {
    listRealCases()
      .then(setCases)
      .catch((failure) => setError(errorMessage(failure)))
  }, [])

  const { form } = useKeepTyping<HTMLElement>({ value: match ? '' : text.trim(), what: '貼上的支出明細' })

  async function runMatch(source: string) {
    setMatching(true)
    setError('')
    try {
      setMatch(await reportsApi.matchExpenseStatement(source))
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setMatching(false)
    }
  }

  async function pickFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) {
      return
    }
    const decoded = decodeStatementFile(await file.arrayBuffer())
    setText(decoded)
    setDone({})
    await runMatch(decoded)
  }

  async function matchAgain() {
    try {
      setMatch(await reportsApi.matchExpenseStatement(text))
    } catch {
      return
    }
  }

  useWhenRecorded(null, () => match && matchAgain())

  async function finish(line: ExpenseMatchLine, message: string) {
    setDone((current) => ({ ...current, [line.line]: message }))
    await matchAgain()
  }

  const actions: Actions = {
    cases,
    payees: {
      options: payeeOptions(contacts, []),
      tradeOf: (payee, trade) => payeeTrade(contacts, payee, trade),
      needs: [contactsInfo],
      contacts,
      onAliasAdded: (updated) => contactsInfo.set(contacts.map((contact) => (contact.id === updated.id ? updated : contact))),
    },
    onMarkPaid: async (line, candidate) => {
      await expensesApi.markExpensesPaid({ ids: [candidate.id], paidOn: line.date })
      await finish(line, `已標記付款：${expenseCandidateTitle(candidate)}`)
    },
    onCreate: async (line, caseId, input, key) => {
      const created = await expensesApi.createExpense(caseId, input, key)
      const caseName = cases.find((c) => c.id === caseId)?.name ?? ''
      await finish(line, `已補記支出：${caseName}・${created.payee}`)
    },
    onStudioCost: (line, { costs, savedId }) => finish(line, `已記工作室開銷：${costs.find(({ id }) => id === savedId)?.name ?? line.merchant}`),
    onSameAsRecorded: (line, candidate) => setDone((current) => ({ ...current, [line.line]: `已記錄：${expenseCandidateTitle(candidate)}` })),
  }

  return (
    <>
      <section ref={form} className="stack" aria-label="貼上支出明細">
        <label className="field">
          <span>貼上信用卡或網銀支出明細</span>
          <textarea
            className="input"
            rows={6}
            value={text}
            placeholder={'例如：\n12/03　12/05　特力屋　1,200\n2026/12/16　跨行轉出　35,000　1,315,000　阿明水電'}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        <div className="grid-2">
          <label className="button button--secondary">
            選 CSV 檔
            <input className="visually-hidden" type="file" accept=".csv,.txt,text/csv,text/plain" onChange={pickFile} />
          </label>
          <button
            type="button"
            className="button"
            disabled={matching || text.trim() === ''}
            onClick={() => {
              setDone({})
              void runMatch(text)
            }}
          >
            {matching ? '比對中…' : '開始對帳'}
          </button>
        </div>
        <p className="hint">貼上的明細不會存起來。</p>
        <ErrorText message={error} reveal />
      </section>
      {match &&
        (match.lines.length === 0 ? (
          <p className="empty">沒有找到支出的金額。請確認貼上的明細包含日期與支出（提出）金額，或信用卡帳單的消費日、商店與金額。</p>
        ) : (
          <section className="stack" aria-label="比對結果">
            <Summary match={match} />
            <ul className="bank-lines">
              {match.lines.map((line) => (
                <ExpenseLine key={line.line} line={line} done={done[line.line]} actions={actions} />
              ))}
            </ul>
          </section>
        ))}
    </>
  )
}

export default ExpenseReconcile
