import { useRef, useState, type FormEvent } from 'react'
import { useUnsavedEdit } from '../../lib/unsavedEdits.ts'

type Props = { visit: string; onSave: (place: string) => Promise<boolean> }

function VisitPlaceField({ visit, onSave }: Props) {
  const [place, setPlace] = useState('')
  const [busy, setBusy] = useState(false)
  const form = useRef<HTMLFormElement>(null)

  async function store(): Promise<boolean> {
    setBusy(true)
    const saved = await onSave(place.trim())
    setBusy(false)
    return saved
  }

  const save = useUnsavedEdit({ dirty: place.trim() !== '', what: `${visit}的地點`, save: store, element: form })

  function submit(event: FormEvent) {
    event.preventDefault()
    void save()
  }

  return (
    <form ref={form} className="appointment__place" onSubmit={submit}>
      <input className="input" aria-label={`${visit}約在哪裡`} maxLength={200} placeholder="約在哪裡？填路名門牌或店名" value={place} onChange={(event) => setPlace(event.target.value)} />
      <button type="submit" className="button button--secondary" disabled={busy || !place.trim()}>
        存
      </button>
    </form>
  )
}

export default VisitPlaceField
