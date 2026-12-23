import MoneyField from './MoneyField.tsx'
import { useRef, useState, type FormEvent } from 'react'
import { api, errorMessage } from '../api/client.ts'
import type { CrewAgreedPaySaved, CrewAssignment, CrewLastPay } from '../api/types.ts'
import { parseClaimAmount } from '../lib/crewClaims.ts'
import { parseDayRate } from '../lib/crewLabor.ts'
import { applyLastPay, hasAgreedPay, lastPayHint, lastPayPerDay, type AgreedPayCrew, type PayField } from '../lib/crewPay.ts'
import { useUnsavedEdit } from '../lib/unsavedEdits.ts'
import AgreedPayConfirm from './AgreedPayConfirm.tsx'
import ErrorText from './ErrorText.tsx'
import MoneyReading from './MoneyReading.tsx'

type Props = {
  crew: AgreedPayCrew & Pick<CrewAssignment, 'id' | 'caseId'>
  who: string
  onSaved: (assignment: CrewAssignment) => void
  sendsElsewhere?: boolean
}

function CrewPayQuickEdit({ crew, who, onSaved, sendsElsewhere = false }: Props) {
  const [open, setOpen] = useState(false)
  const [field, setField] = useState<PayField>({ text: '', auto: false })
  const [last, setLast] = useState<CrewLastPay | null>(null)
  const [byDay, setByDay] = useState(false)
  const touched = useRef(false)
  const form = useRef<HTMLFormElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState<CrewAgreedPaySaved | null>(null)
  const amount = byDay ? parseDayRate(field.text) : parseClaimAmount(field.text)
  const hint = lastPayHint(last, crew.trade, byDay)

  async function start() {
    touched.current = false
    setOpen(true)
    if (!crew.crewName.trim()) {
      return
    }
    const found = await api
      .crewLastPay(crew.caseId, crew.crewName, crew.trade)
      .then((response) => response.last ?? null)
      .catch(() => null)
    setLast(found)
    if (touched.current) {
      return
    }
    const perDay = lastPayPerDay(found, crew.trade)
    setByDay(perDay)
    setField((current) => applyLastPay(current, lastPayHint(found, crew.trade, perDay)))
  }

  function chooseByDay(next: boolean) {
    touched.current = true
    setByDay(next)
    setField((current) => applyLastPay(current.auto ? { text: '', auto: false } : current, lastPayHint(last, crew.trade, next)))
  }

  async function save(): Promise<boolean> {
    if (amount === null) {
      return false
    }
    setBusy(true)
    try {
      const stored = await (byDay ? api.setCrewAgreedPay(crew.id, null, amount) : api.setCrewAgreedPay(crew.id, amount))
      setError('')
      if (sendsElsewhere) {
        onSaved(stored)
      } else {
        setSaved(stored)
      }
      setBusy(false)
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
      return false
    }
  }

  useUnsavedEdit({ dirty: open && saved === null && field.text.trim() !== '', what: `${who}的工錢`, save, element: form })

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    void save()
  }

  if (hasAgreedPay(saved)) {
    return <AgreedPayConfirm saved={saved} who={who} onDone={() => onSaved(saved)} />
  }

  if (!open) {
    return (
      <div className="crew-row__pay">
        <button type="button" className="crew-pay-mark" aria-label={`${who}：還沒講好工錢 填上`} onClick={start}>
          <span>還沒講好工錢</span>
          <span className="crew-pay-mark__action">填上<span aria-hidden="true"> ›</span></span>
        </button>
      </div>
    )
  }

  return (
    <form ref={form} className="crew-row__pay stack" onSubmit={handleSubmit} aria-label={`${who}的議定工錢`}>
      <div className="chip-row" role="group" aria-label="工錢算法">
        <button type="button" className={`chip-link${byDay ? '' : ' chip-link--active'}`} aria-pressed={!byDay} onClick={() => chooseByDay(false)}>
          包工
        </button>
        <button type="button" className={`chip-link${byDay ? ' chip-link--active' : ''}`} aria-pressed={byDay} onClick={() => chooseByDay(true)}>
          點工（每工）
        </button>
      </div>
      <MoneyField
        label={`${byDay ? '每工單價' : '議定工錢'}（${crew.trade}）`}
        placeholder={byDay ? '例：2800' : '例：65000'}
        value={field.text}
        autoFocus
        onChange={(text) => {
          touched.current = true
          setField({ text, auto: false })
        }}
      />
      <MoneyReading text={field.text} />
      {hint && <p className="muted">{hint.text}</p>}
      <ErrorText message={error} />
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" onClick={() => setOpen(false)}>
          取消
        </button>
        <button type="submit" className="button button--primary" disabled={busy || amount === null}>
          存工錢
        </button>
      </div>
    </form>
  )
}

export default CrewPayQuickEdit
