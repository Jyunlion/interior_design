import { useId, useState, type FormEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { ShareView } from '../../api/types.ts'
import { maxSignerNameLength, missingNameError, useSignerField, useSignerName } from '../../lib/signerName.ts'
import { useReloadWhenChanged } from '../../lib/sharedPage.ts'
import { useFieldError } from '../../lib/useFieldError.ts'
import ErrorText from '../ErrorText.tsx'
import SignaturePad from './SignaturePad.tsx'
import SignerNameField from './SignerNameField.tsx'
import { errorMessage } from '../../api/request.ts'

type ConfirmProps = {
  label: string
  hint?: string
  onConfirm: (name: string, signature: string) => Promise<ShareView>
  onUpdated: (view: ShareView) => void
  blocker?: string
  requireSignature?: boolean
  initialName?: string
  onNameChange?: (name: string) => void
  compactName?: boolean
  second?: boolean
  precheck?: () => boolean
  buttonPlace?: HTMLElement | null
  askFirst?: (confirmAnyway: ReactNode) => ReactNode
}

function ConfirmForm({ label, hint, onConfirm, onUpdated, blocker = '', requireSignature = false, initialName, onNameChange, compactName = false, second = false, precheck, buttonPlace, askFirst }: ConfirmProps) {
  const formId = useId()
  const reloadWhenChanged = useReloadWhenChanged()
  const [ownName, setOwnName, rememberOwnName] = useSignerName(initialName)
  const field = useSignerField()
  const name = compactName ? field.name : ownName
  const rememberName = compactName ? field.remember : rememberOwnName
  const [signature, setSignature] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [asked, setAsked] = useState(false)
  const signatureField = useFieldError<'signature'>()
  const nameField = useFieldError<'name'>()

  function handleSignature(dataUrl: string) {
    setSignature(dataUrl)
    signatureField.clear('signature')
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const nameMissing = !name.trim()
    const signatureMissing = requireSignature && !signature
    const ready = precheck?.() ?? true
    if (nameMissing || signatureMissing || !ready) {
      setError('')
      if (signatureMissing) {
        signatureField.fail('signature', '請在框內簽名')
      }
      if (nameMissing && compactName) {
        setError(missingNameError(field))
      } else if (nameMissing) {
        nameField.fail('name', '請輸入您的姓名')
      }
      return
    }
    if (askFirst && !asked) {
      setAsked(true)
      return
    }
    setBusy(true)
    try {
      const view = await onConfirm(name.trim(), signature)
      rememberName(name)
      onUpdated(view)
    } catch (failure) {
      const reloaded = await reloadWhenChanged(failure)
      if (reloaded) {
        rememberName(name)
      }
      setError(reloaded ? '' : errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  const button = (
    <button type="submit" form={formId} className={`button ${second ? 'button--secondary' : 'button--primary'}`} disabled={busy || Boolean(blocker)}>
      {label}
    </button>
  )

  return (
    <form id={formId} className="stack card no-print" onSubmit={handleSubmit}>
      {hint && <p className="hint">{hint}</p>}
      {compactName ? (
        <SignerNameField field={field} />
      ) : (
        <div className="stack">
          <label className="field">
            <span>您的姓名</span>
            <input
              className="input"
              value={ownName}
              onChange={(e) => {
                setOwnName(e.target.value)
                onNameChange?.(e.target.value)
                nameField.clear('name')
              }}
              maxLength={maxSignerNameLength}
              autoComplete="name"
              {...nameField.control('name')}
            />
          </label>
          <ErrorText message={nameField.message('name')} id={nameField.errorId('name')} />
        </div>
      )}
      {requireSignature && (
        <SignaturePad
          onChange={handleSignature}
          error={signatureField.message('signature')}
          errorId={signatureField.errorId('signature')}
          control={signatureField.control('signature')}
        />
      )}
      <ErrorText message={error} />
      {blocker && <p className="text-warning">{blocker}</p>}
      {askFirst && asked ? (
        askFirst(
          <button type="submit" className="button button--secondary" disabled={busy}>
            不看了，直接簽名
          </button>,
        )
      ) : buttonPlace ? (
        createPortal(button, buttonPlace)
      ) : (
        button
      )}
    </form>
  )
}

export default ConfirmForm
