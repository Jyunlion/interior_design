import { useState, type FormEvent } from 'react'

type Props = { visit: string; onSave: (place: string) => Promise<unknown> }

function VisitPlaceField({ visit, onSave }: Props) {
  const [place, setPlace] = useState('')
  const [busy, setBusy] = useState(false)

  async function save(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    await onSave(place.trim())
    setBusy(false)
  }

  return (
    <form className="appointment__place" onSubmit={(event) => void save(event)}>
      <input className="input" aria-label={`${visit}約在哪裡`} maxLength={200} placeholder="約在哪裡？填路名門牌或店名" value={place} onChange={(event) => setPlace(event.target.value)} />
      <button type="submit" className="button button--secondary" disabled={busy || !place.trim()}>
        存
      </button>
    </form>
  )
}

export default VisitPlaceField
