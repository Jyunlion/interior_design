import { useState } from 'react'
import { intakeApi } from '../../api/intakes.ts'
import type { ClientIntake } from '../../api/types.ts'
import { intakeTitle } from '../../lib/clientIntakes.ts'
import { useKeepTyping } from '../../lib/unsavedEdits.ts'
import ErrorText from '../ErrorText.tsx'
import { errorMessage } from '../../api/request.ts'
import SeenBy from '../SeenBy.tsx'

type Props = { intake: ClientIntake; onSaved: () => void }

function useIntakeText({ intake, field, what, onSaved }: Props & { field: 'label' | 'note'; what: string }) {
  const [text, setText] = useState(intake[field])
  const [saved, setSaved] = useState(intake[field])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function store(): Promise<boolean> {
    setBusy(true)
    try {
      const stored = await intakeApi.update(intake.id, { label: intake.label, note: intake.note, [field]: text.trim() })
      setText(stored[field])
      setSaved(stored[field])
      setError('')
      onSaved()
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    } finally {
      setBusy(false)
    }
  }

  const { form, submit } = useKeepTyping({ value: text, saved, what: `${intakeTitle(intake)}的${what}`, save: store })
  return { text, setText, changed: text !== saved, busy, error, form, submit }
}

export function ProspectNote({ intake, onSaved }: Props) {
  const { text, setText, changed, busy, error, form, submit } = useIntakeText({ intake, field: 'note', what: '筆記', onSaved })
  return (
    <form ref={form} className="stack" onSubmit={submit} aria-label="筆記">
      <label className="field">
        <span>
          筆記
          <SeenBy who="me" />
        </span>
        <textarea className="input" rows={3} maxLength={500} value={text} placeholder="例：朋友介紹、怕吵、最後由太太決定" onChange={(event) => setText(event.target.value)} />
      </label>
      <ErrorText message={error} />
      {changed && (
        <button type="submit" className="button button--secondary button--small prospect-note__save" disabled={busy}>
          儲存筆記
        </button>
      )}
    </form>
  )
}

export function ProspectNameForm({ intake, onSaved, onCancel }: Props & { onCancel: () => void }) {
  const { text, setText, busy, error, form, submit } = useIntakeText({ intake, field: 'label', what: '稱呼', onSaved })
  return (
    <form ref={form} className="stack" onSubmit={submit} aria-label={`改稱呼：${intakeTitle(intake)}`}>
      <label className="field">
        <span>稱呼（會出現在對方畫面）</span>
        <input className="input" maxLength={40} value={text} onChange={(event) => setText(event.target.value)} />
      </label>
      <ErrorText message={error} />
      <div className="button-row">
        <button type="submit" className="button button--primary button--small" disabled={busy}>
          儲存稱呼
        </button>
        <button type="button" className="button button--quiet button--small" onClick={onCancel}>
          取消
        </button>
      </div>
    </form>
  )
}
