import { useState } from 'react'
import type { Measurement } from '../api/types.ts'
import { halfWidth } from '../lib/format.ts'
import { formatTenths, totalPingTenths } from '../lib/measurements.ts'
import ErrorText from './ErrorText.tsx'
import { errorMessage } from '../api/request.ts'

function CaseAreaAsk({ spaces, onSave }: { spaces: Measurement[]; onSave: (areaPing: number) => Promise<void> }) {
  const [typed, setTyped] = useState(() => (spaces.length > 0 ? formatTenths(totalPingTenths(spaces)) : ''))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function save() {
    const areaPing = Number(halfWidth(typed).trim())
    if (!(areaPing > 0)) {
      setError('坪數請填大於 0 的數字')
      return
    }
    setBusy(true)
    try {
      await onSave(areaPing)
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

  return (
    <form
      className="past-area"
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
    >
      <label>
        這個案子
        <input className="input" inputMode="decimal" aria-label="這個案子的坪數" value={typed} onChange={(event) => setTyped(event.target.value)} />坪
      </label>
      <button type="submit" className="button button--secondary" disabled={busy}>
        存好並換算
      </button>
      <ErrorText message={error} />
    </form>
  )
}

export default CaseAreaAsk
