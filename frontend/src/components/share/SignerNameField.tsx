import { useEffect, useRef } from 'react'
import { maxSignerNameLength, type SignerField } from '../../lib/signerName.ts'

function SignerNameField({ field, focused = false }: { field: SignerField; focused?: boolean }) {
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (focused) {
      input.current?.focus()
    }
  }, [focused])
  if (field.shared) {
    return null
  }
  if (!field.editing) {
    return (
      <p className="signer-name">
        <span className="muted">署名</span> <strong>{field.name}</strong>
        <button type="button" className="button button--quiet button--small" onClick={field.edit}>
          不是我，改名
        </button>
      </p>
    )
  }
  return (
    <label className="field">
      <span>您的姓名</span>
      <input ref={input} className="input" value={field.name} onChange={(e) => field.setName(e.target.value)} maxLength={maxSignerNameLength} autoComplete="name" />
    </label>
  )
}

export default SignerNameField
