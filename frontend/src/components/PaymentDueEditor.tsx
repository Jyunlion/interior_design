import { useState } from 'react'
import { todayInTaipei } from '../lib/format.ts'
import { maxPaymentDueDaysAway, paymentDuePresets } from '../lib/paymentDue.ts'
import { addDays } from '../lib/schedule.ts'
import '../styles/payment-due.css'

type Props = {
  name: string
  text: string
  dueOn: string
  note?: string
  onSave: (dueOn: string) => Promise<boolean> | boolean
}

function PaymentDueEditor({ name, text, dueOn, note, onSave }: Props) {
  const today = todayInTaipei()
  const [editing, setEditing] = useState(false)
  const [picked, setPicked] = useState(dueOn)
  const [saving, setSaving] = useState(false)
  const latest = addDays(today, maxPaymentDueDaysAway)
  const valid = picked >= today && picked <= latest

  async function save() {
    setSaving(true)
    if (await onSave(picked)) {
      setEditing(false)
    }
    setSaving(false)
  }

  if (!editing) {
    return (
      <div className="payment-due">
        <div className="row">
          <span>{text}</span>
          <button
            type="button"
            className="button button--quiet button--small"
            aria-label={`改付款期限：${name}`}
            onClick={() => {
              setPicked(dueOn < today ? today : dueOn)
              setEditing(true)
            }}
          >
            改期限
          </button>
        </div>
        {note && <p className="hint">{note}</p>}
      </div>
    )
  }
  return (
    <div className="payment-due stack" role="group" aria-label={`${name}付款期限`}>
      <div className="chip-row">
        {paymentDuePresets.map((days) => {
          const date = addDays(today, days)
          return (
            <button key={days} type="button" className={picked === date ? 'chip-link chip-link--active' : 'chip-link'} aria-pressed={picked === date} onClick={() => setPicked(date)}>
              {days} 天後
            </button>
          )
        })}
      </div>
      <label className="field">
        <span>付款期限</span>
        <input className="input" type="date" min={today} max={latest} value={picked} onChange={(event) => setPicked(event.target.value)} />
      </label>
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" onClick={() => setEditing(false)}>
          取消
        </button>
        <button type="button" className="button button--primary" disabled={saving || !valid} onClick={() => void save()}>
          改成這天
        </button>
      </div>
    </div>
  )
}

export default PaymentDueEditor
