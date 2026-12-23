import type { FormEvent } from 'react'
import { sharedSignerInputId, maxSignerNameLength, useSignerField } from '../../lib/signerName.ts'

function CrewSignerBar() {
  const field = useSignerField()
  if (!field.editing) {
    return (
      <div className="signer-name crew-signer no-print" role="group" aria-label="署名">
        <span>
          <span className="muted">署名：</span>
          <strong>{field.name}</strong>
        </span>
        <button type="button" className="button button--quiet button--small" onClick={field.edit}>
          不是我，改名
        </button>
      </div>
    )
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (field.name.trim()) {
      field.remember(field.name)
    }
  }

  return (
    <form className="crew-signer crew-signer--editing no-print" onSubmit={handleSubmit} aria-label="署名">
      <label className="field">
        <span>您的姓名（回報時會署這個名字）</span>
        <input id={sharedSignerInputId} className="input" value={field.name} onChange={(e) => field.setName(e.target.value)} maxLength={maxSignerNameLength} autoComplete="name" />
      </label>
      <button type="submit" className="button button--secondary" disabled={!field.name.trim()}>
        好
      </button>
    </form>
  )
}

export default CrewSignerBar
