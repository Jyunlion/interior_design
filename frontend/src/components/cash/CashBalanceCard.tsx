import { useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import type { CashBalance } from '../../api/types.ts'
import { balanceStory, checkQuestion, includedCosts, moveLink } from '../../lib/cashBalance.ts'
import { itemTitle } from '../../lib/cashFlow.ts'
import { foldRows } from '../../lib/foldRows.ts'
import { formatNearDate, moneyExample, parseMoney } from '../../lib/format.ts'
import { useUnsavedEdit } from '../../lib/unsavedEdits.ts'
import ErrorText from '../ErrorText.tsx'
import Money from '../Money.tsx'
import MoneyField from '../MoneyField.tsx'
import MoneyReading from '../MoneyReading.tsx'
import MoreRows from '../MoreRows.tsx'
import StudioCostMove from './StudioCostMove.tsx'
import { reportsApi } from '../../api/reports.ts'
import { errorMessage } from '../../api/request.ts'

const shownMoves = 8

function BalanceForm({ onSave, onCancel }: { onSave: (amount: number) => Promise<void>; onCancel?: () => void }) {
  const form = useRef<HTMLFormElement>(null)
  const [text, setText] = useState('')
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState('')

  async function save(): Promise<boolean> {
    const amount = text.trim() === '' ? null : parseMoney(text)
    if (amount === null) {
      setProblem(moneyExample)
      return false
    }
    setSaving(true)
    setProblem('')
    try {
      await onSave(amount)
      return true
    } catch (failure) {
      setProblem(errorMessage(failure))
      return false
    } finally {
      setSaving(false)
    }
  }

  useUnsavedEdit({ dirty: text.trim() !== '', what: '帳上現金', save, element: form })

  function submit(event: FormEvent) {
    event.preventDefault()
    void save()
  }

  return (
    <form ref={form} className="cash-balance__form" onSubmit={submit} noValidate>
      <MoneyField label="現在帳上現金" value={text} onChange={setText} autoFocus={onCancel !== undefined} />
      <MoneyReading text={text} explained={problem !== ''} />
      <ErrorText message={problem} />
      <div className="cash-balance__actions">
        <button className="button button--primary" type="submit" disabled={saving}>
          {saving ? '儲存中…' : '儲存'}
        </button>
        {onCancel && (
          <button className="button button--secondary" type="button" onClick={onCancel}>
            取消
          </button>
        )}
      </div>
    </form>
  )
}

function BalanceMoves({ balance, today, onCostSaved }: { balance: CashBalance; today: string; onCostSaved: () => void }) {
  const [allShown, setAllShown] = useState(false)
  const story = balanceStory(balance, today)
  if (balance.moves.length === 0) {
    return <p className="cash-balance__story">{story}</p>
  }
  const { first, hidden } = foldRows(balance.moves, shownMoves)
  return (
    <details className="cash-balance__moves">
      <summary>{story}</summary>
      <ul>
        {(allShown ? balance.moves : first).map((move) => move.studioCost && !move.studioCost.once ? (
          <li key={`${move.kind}-${move.id}-${move.on}`}>
            <StudioCostMove cost={move.studioCost} today={today} justRecorded={move.on === balance.enteredOn} onSaved={onCostSaved} />
          </li>
        ) : (
          <li key={`${move.kind}-${move.id}`}>
            <Link className="group__link" to={moveLink(move)}>
              <span className="group__main">
                <span className="group__title">
                  {itemTitle(move)}
                </span>
                <span className="muted">
                  {formatNearDate(move.on)}
                  {move.on === balance.enteredOn && '，填好之後才記的'}
                </span>
              </span>
              <span className={move.direction === 'in' ? 'cash-in' : 'cash-out'}>
                {move.direction === 'in' ? '+' : '−'}
                <Money amount={move.amount} />
              </span>
            </Link>
          </li>
        ))}
        <MoreRows hidden={hidden} unit="筆" open={allShown} onToggle={() => setAllShown(!allShown)} />
      </ul>
      <p className="hint">付款日在 {formatNearDate(balance.enteredOn)} 以前的，當作填的時候已經在帳上，後來才補記也不再加減。</p>
    </details>
  )
}

type Props = { balance: CashBalance | null; today: string; onSaved: (balance: CashBalance) => void; onCostSaved: () => void }

function CashBalanceCard({ balance, today, onSaved, onCostSaved }: Props) {
  const [editing, setEditing] = useState(false)
  const [accepting, setAccepting] = useState(false)
  const [problem, setProblem] = useState('')

  async function save(amount: number) {
    onSaved(await reportsApi.saveCashBalance({ amount, fromPhone: false }))
    setEditing(false)
  }

  async function accept(amount: number) {
    setAccepting(true)
    setProblem('')
    try {
      await save(amount)
    } catch (failure) {
      setProblem(errorMessage(failure))
    } finally {
      setAccepting(false)
    }
  }

  if (!balance) {
    return (
      <div className="cash-balance cash-balance--empty">
        <BalanceForm onSave={save} />
      </div>
    )
  }
  const included = includedCosts(balance, today)
  return (
    <div className="cash-balance">
      {editing ? (
        <BalanceForm onSave={save} onCancel={() => setEditing(false)} />
      ) : (
        <div className="cash-balance__now">
          <span>
            <span className="muted">今天帳上約</span>
            <strong>
              <Money amount={balance.now} />
            </strong>
          </span>
          {!balance.check && (
            <button className="button button--secondary" type="button" onClick={() => setEditing(true)}>
              改金額
            </button>
          )}
        </div>
      )}
      <BalanceMoves balance={balance} today={today} onCostSaved={onCostSaved} />
      {included && <p className="hint cash-balance__included">{included}</p>}
      {balance.check && !editing && (
        <div className="cash-balance__check" role="group" aria-label="和銀行對帳">
          <p>{checkQuestion(balance)}</p>
          <div className="cash-balance__actions">
            <button className="button button--secondary" type="button" disabled={accepting} onClick={() => void accept(balance.now)}>
              {accepting ? '儲存中…' : '和銀行一樣'}
            </button>
            <button className="button button--secondary" type="button" onClick={() => setEditing(true)}>
              不一樣，改金額
            </button>
          </div>
          <ErrorText message={problem} />
        </div>
      )}
    </div>
  )
}

export default CashBalanceCard
