import { useState, type FormEvent } from 'react'
import { errorMessage } from '../../api/client.ts'
import type { ShareView } from '../../api/types.ts'
import ErrorText from '../ErrorText.tsx'
import SignaturePad from './SignaturePad.tsx'


type ConfirmProps = {
  label: string
  hint: string
  onConfirm: (name: string, signature: string) => Promise<ShareView>
  onUpdated: (view: ShareView) => void
  blocker?: string
  requireSignature?: boolean
}


function ConfirmForm({ label, hint, onConfirm, onUpdated, blocker = '', requireSignature = false }: ConfirmProps) {
  const [name, setName] = useState('')
  const [signature, setSignature] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!name.trim()) {
      setError('請輸入您的姓名')
      return
    }
    if (requireSignature && !signature) {
      setError('請在框內簽名')
      return
    }
    setBusy(true)
    try {
      onUpdated(await onConfirm(name.trim(), signature))
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="stack card no-print" onSubmit={handleSubmit}>
      <p className="hint">{hint}</p>
      <label className="field">
        <span>您的姓名</span>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
      </label>
      {requireSignature && <SignaturePad onChange={setSignature} />}
      <ErrorText message={error} />
      {blocker && <p className="text-warning">{blocker}</p>}
      <button type="submit" className="button button--primary" disabled={busy || Boolean(blocker)}>
        {label}
      </button>
    </form>
  )
}

export default ConfirmForm
