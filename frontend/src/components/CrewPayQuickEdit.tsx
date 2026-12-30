import MoneyField from './MoneyField.tsx'
import { useRef, useState, type FormEvent } from 'react'
import type { CrewAgreedPaySaved, CrewAssignment } from '../api/types.ts'
import { parseClaimAmount } from '../lib/crewClaims.ts'
import { parseDayRate } from '../lib/crewLabor.ts'
import { hasAgreedPay, type AgreedPayCrew } from '../lib/crewPay.ts'
import { useUnsavedEdit } from '../lib/unsavedEdits.ts'
import { extrasToSave, extrasUndecided, payWithExtras, type ExtraChoices } from '../lib/crewExtras.ts'
import AgreedPayConfirm from './AgreedPayConfirm.tsx'
import ErrorText from './ErrorText.tsx'
import ExtrasInPay from './ExtrasInPay.tsx'
import MoneyReading from './MoneyReading.tsx'
import { useAgreedPay } from '../lib/useAgreedPay.ts'
import LookupNote from './LookupNote.tsx'
import { visitsApi } from '../api/visits.ts'
import { errorMessage } from '../api/request.ts'

type Props = {
  crew: AgreedPayCrew & Pick<CrewAssignment, 'id' | 'caseId' | 'extraAsks'>
  who: string
  onSaved: (assignment: CrewAssignment) => void
  sendsElsewhere?: boolean
  startsOpen?: boolean
  onSkip?: () => void
}

function CrewPayQuickEdit({ crew, who, onSaved, sendsElsewhere = false, startsOpen = false, onSkip }: Props) {
  const [open, setOpen] = useState(startsOpen)
  const [saved, setSaved] = useState<CrewAgreedPaySaved | null>(null)

  if (hasAgreedPay(saved)) {
    return <AgreedPayConfirm saved={saved} who={who} onDone={() => onSaved(saved)} />
  }
  if (!open) {
    return (
      <div className="crew-row__pay">
        <button type="button" className="crew-pay-mark" aria-label={`${who}：還沒講好工錢 填上`} onClick={() => setOpen(true)}>
          <span>還沒講好工錢</span>
          <span className="crew-pay-mark__action">填上<span aria-hidden="true"> ›</span></span>
        </button>
      </div>
    )
  }
  return <PayForm crew={crew} who={who} onStored={sendsElsewhere ? onSaved : setSaved} onCancel={onSkip ?? (() => setOpen(false))} cancelLabel={onSkip ? '先不填' : '取消'} />
}

type FormProps = Pick<Props, 'crew' | 'who'> & { onStored: (stored: CrewAgreedPaySaved) => void; onCancel: () => void; cancelLabel: string }

function PayForm({ crew, who, onStored, onCancel, cancelLabel }: FormProps) {
  const pay = useAgreedPay({ caseId: crew.caseId, crewName: crew.crewName, trade: crew.trade, followsLastTerms: true })
  const { byDay } = pay
  const form = useRef<HTMLFormElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [choices, setChoices] = useState<ExtraChoices>({})
  const [extrasMissed, setExtrasMissed] = useState(false)
  const asks = byDay ? [] : (crew.extraAsks ?? [])
  const undecided = extrasUndecided(asks, choices)
  const amount = byDay ? parseDayRate(pay.text) : parseClaimAmount(pay.text)

  async function save(): Promise<boolean> {
    if (amount === null) {
      return false
    }
    if (undecided) {
      setExtrasMissed(true)
      return false
    }
    setBusy(true)
    try {
      onStored(await (byDay ? visitsApi.setCrewAgreedPay(crew.id, null, amount) : visitsApi.setCrewAgreedPay(crew.id, payWithExtras(amount, asks, choices), undefined, extrasToSave(asks, choices))))
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    } finally {
      setBusy(false)
    }
  }

  useUnsavedEdit({ dirty: pay.text.trim() !== '', what: `${who}的工錢`, save, element: form, notSent: pay.prefilled })

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    void save()
  }

  return (
    <form ref={form} className="crew-row__pay stack" onSubmit={handleSubmit} aria-label={`${who}的議定工錢`}>
      <div className="chip-row" role="group" aria-label="工錢算法">
        <button type="button" className={`chip-link${byDay ? '' : ' chip-link--active'}`} aria-pressed={!byDay} onClick={() => pay.chooseByDay(false)}>
          包工
        </button>
        <button type="button" className={`chip-link${byDay ? ' chip-link--active' : ''}`} aria-pressed={byDay} onClick={() => pay.chooseByDay(true)}>
          點工（每工）
        </button>
      </div>
      <MoneyField
        label={`${byDay ? '每工單價' : '議定工錢'}（${crew.trade}）`}
        placeholder={byDay ? '例：2800' : '例：65000'}
        value={pay.text}
        autoFocus
        onChange={pay.type}
      />
      <MoneyReading text={pay.text} />
      {pay.hint && <p className="muted">{pay.hint}</p>}
      <LookupNote need={pay.lookup} loading="正在查上次的工錢…" failed="沒查到這位師傅上次的工錢，可以直接填。" />
      <ExtrasInPay asks={asks} pay={amount} choices={choices} error={extrasMissed && undecided ? '先選追加的錢有沒有含在工錢裡' : ''} onChoose={setChoices} />
      <ErrorText message={error} />
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" onClick={onCancel}>
          {cancelLabel}
        </button>
        <button type="submit" className="button button--primary" disabled={busy || amount === null}>
          存工錢
        </button>
      </div>
    </form>
  )
}

export default CrewPayQuickEdit
