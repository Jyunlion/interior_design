import { useState } from 'react'
import type { StudioCostDue, StudioCosts } from '../api/types.ts'
import { monthName } from '../lib/dateText.ts'
import { formatMoney, moneyExample, parseMoney } from '../lib/format.ts'
import { useKeepTyping } from '../lib/unsavedEdits.ts'
import ErrorText from './ErrorText.tsx'
import MoneyField from './MoneyField.tsx'
import MoneyReading from './MoneyReading.tsx'
import '../styles/studio-costs.css'
import { reportsApi } from '../api/reports.ts'
import { errorMessage } from '../api/request.ts'

type Change = (amount: number | null) => Promise<boolean>

function AmountForm({ due, onSave, onCancel }: { due: StudioCostDue; onSave: Change; onCancel: () => void }) {
  const [text, setText] = useState('')
  const [problem, setProblem] = useState('')

  async function save(): Promise<boolean> {
    const amount = text.trim() === '' ? null : parseMoney(text)
    if (amount === null || amount < 0) {
      setProblem(moneyExample)
      return false
    }
    setProblem('')
    return onSave(amount)
  }

  const { form, submit } = useKeepTyping({ value: text, what: `${due.name}這個月的金額`, save })

  return (
    <form ref={form} className="stack" onSubmit={submit} noValidate>
      <MoneyField label={`${monthName(due.on)}的金額（NT$）`} value={text} onChange={setText} placeholder={String(due.usualAmount)} autoFocus />
      <MoneyReading text={text} explained={problem !== ''} />
      <ErrorText message={problem} />
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" onClick={onCancel}>
          取消
        </button>
        <button type="submit" className="button button--primary">
          儲存
        </button>
      </div>
    </form>
  )
}

type Props = { costId: number; due: StudioCostDue; today: string; onSaved: (costs: StudioCosts) => void }

function StudioCostMonth({ costId, due, today, onSaved }: Props) {
  const [writing, setWriting] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const about = `${due.name} ${monthName(due.on)}`

  const change: Change = async (amount) => {
    setBusy(true)
    try {
      onSaved(await reportsApi.setStudioCostMonth(costId, due.month, { amount }))
      setError('')
      setWriting(false)
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="studio-cost-month" role="group" aria-label={`${about}這一次`}>
      {writing ? (
        <AmountForm due={due} onSave={change} onCancel={() => setWriting(false)} />
      ) : (
        <div className="studio-cost-month__choices">
          {due.amount !== due.usualAmount && (
            <button type="button" className="button button--secondary button--small" disabled={busy} onClick={() => void change(null)}>
              照平常 {formatMoney(due.usualAmount).replace('NT$ ', '')}
            </button>
          )}
          {due.amount !== 0 && (
            <button type="button" className="button button--secondary button--small" disabled={busy} onClick={() => void change(0)}>
              {due.on > today ? '這個月不付' : '這個月沒付'}
            </button>
          )}
          <button type="button" className="button button--secondary button--small" disabled={busy} onClick={() => setWriting(true)}>
            金額不同
          </button>
        </div>
      )}
      <ErrorText message={error} />
    </div>
  )
}

export default StudioCostMonth
