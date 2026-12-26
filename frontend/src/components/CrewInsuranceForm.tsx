import { useState } from 'react'
import type { CrewInsuranceInput } from '../api/types.ts'
import ErrorText from './ErrorText.tsx'
import { useKeepTyping } from '../lib/unsavedEdits.ts'
import { errorMessage } from '../api/request.ts'

type Props = {
  initial: CrewInsuranceInput
  submitLabel: string
  onSave: (input: CrewInsuranceInput) => Promise<void>
  onCancel?: () => void
}

function CrewInsuranceForm({ initial, submitLabel, onSave, onCancel }: Props) {
  const [expiresOn, setExpiresOn] = useState(initial.expiresOn)
  const [note, setNote] = useState(initial.note)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function store(): Promise<boolean> {
    setBusy(true)
    try {
      await onSave({ expiresOn, note })
      setError('')
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    } finally {
      setBusy(false)
    }
  }

  const { form, submit } = useKeepTyping({ value: [expiresOn, note], what: '意外險', save: store })

  return (
    <form className="stack" ref={form} onSubmit={submit}>
      <label className="field">
        <span>意外險到期日</span>
        <input className="input" type="date" value={expiresOn} onChange={(e) => setExpiresOn(e.target.value)} />
      </label>
      <label className="field">
        <span>保險公司或保單號碼（選填）</span>
        <input className="input" maxLength={100} placeholder="例：富邦產險" value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      <ErrorText message={error} />
      <div className={onCancel ? 'button-row button-row--split' : 'button-row'}>
        {onCancel && (
          <button type="button" className="button button--secondary" onClick={onCancel}>
            取消
          </button>
        )}
        <button type="submit" className={onCancel ? 'button button--primary' : 'button button--primary button--block'} disabled={busy}>
          {submitLabel}
        </button>
      </div>
    </form>
  )
}

export default CrewInsuranceForm
