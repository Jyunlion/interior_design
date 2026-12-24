import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { PunchItemInput } from '../../api/types.ts'
import { useDefectChoices } from '../../lib/defectChoices.ts'
import type { KeptForm } from '../../lib/keptForm.ts'
import { describedPunch, missingInPunch } from '../../lib/punch.ts'
import { revealField } from '../../lib/reveal.ts'
import { sameTrade } from '../../lib/tradeKey.ts'
import { differs, useGuardedClose, useUnsavedEdit } from '../../lib/unsavedEdits.ts'
import ChipField from '../ChipField.tsx'
import PhotoUploader from '../PhotoUploader.tsx'

const emptyInput: PunchItemInput = { location: '', description: '', trade: '', photoIds: [] }

type Props = {
  caseId: number
  initial?: PunchItemInput
  submitLabel: string
  added?: number
  onSubmit: (input: PunchItemInput) => Promise<boolean>
  onCancel?: () => void
  kept?: KeptForm<PunchItemInput>
}

const missingLabels = { description: '還缺照片或說明', location: '再選位置或工種' }

const stayOpen = () => undefined
const samePlace = (choice: string, place: string) => choice === place.trim()

function PunchForm({ caseId, initial = emptyInput, submitLabel, added, onSubmit, onCancel, kept }: Props) {
  const [opened, setOpened] = useState(kept?.initial ?? initial)
  const [input, setInput] = useState<PunchItemInput>(kept?.initial ?? initial)
  const [busy, setBusy] = useState(false)
  const [photosPending, setPhotosPending] = useState(kept?.waiting ?? 0)
  const [round, setRound] = useState(0)
  const form = useRef<HTMLFormElement>(null)
  const firstPlace = useRef<HTMLButtonElement>(null)
  const description = useRef<HTMLTextAreaElement>(null)
  const choices = useDefectChoices(caseId)
  const set = (patch: Partial<PunchItemInput>) => setInput((current) => ({ ...current, ...patch }))

  async function store(): Promise<boolean> {
    setBusy(true)
    const saved = await onSubmit(describedPunch(input))
    setBusy(false)
    if (saved && added !== undefined) {
      const next = { ...emptyInput, location: input.location }
      setOpened(next)
      setInput(next)
      setRound((current) => current + 1)
    }
    return saved
  }

  const photos = input.photoIds.length + photosPending
  const missing = missingInPunch(input, photos)
  const uploading = photosPending > 0 && !kept

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (missing) {
      revealField({ location: firstPlace, description }[missing].current)
    } else {
      void store()
    }
  }

  useUnsavedEdit({ dirty: !kept && differs(input, opened), what: `缺失 ${input.description.trim()}`.trim(), save: async () => !missing && !uploading && !busy && store(), element: form })
  const close = useGuardedClose(form, onCancel ?? stayOpen)
  useEffect(() => kept?.keep(input, photosPending), [kept, input, photosPending])

  return (
    <form ref={form} className="card stack" onSubmit={handleSubmit}>
      {added !== undefined && added > 0 && (
        <p className="saved-line" role="status">
          ✓ 已記下 {added} 項，可以接著記下一項
        </p>
      )}
      <PhotoUploader
        key={round}
        caseId={caseId}
        photoIds={input.photoIds}
        onChange={(change) => setInput((current) => ({ ...current, photoIds: change(current.photoIds) }))}
        onPendingChange={setPhotosPending}
        addLabel={photos > 0 ? '再加照片' : '拍照或選照片'}
        {...kept?.photos}
      />
      <ChipField label="位置" value={input.location} choices={choices.places} ready={choices.ready} placeholder="例：主臥衣櫃旁" matches={samePlace} firstChip={firstPlace} onChange={(location) => set({ location })} />
      <ChipField label="工種" value={input.trade} choices={choices.trades} ready={choices.ready} placeholder="例：油漆" matches={sameTrade} onChange={(trade) => set({ trade })} />
      <label className="field">
        <span>缺失說明</span>
        <textarea ref={description} className="input" rows={2} placeholder={photos > 0 ? '可不填，師傅看照片' : '例：門片刮傷'} value={input.description} onChange={(e) => set({ description: e.target.value })} />
      </label>
      <div className="button-row button-row--split">
        {onCancel && (
          <button type="button" className="button button--secondary" onClick={close}>
            {added ? '完成' : '取消'}
          </button>
        )}
        <button type="submit" className={`button ${missing ? 'button--secondary' : 'button--primary'}`} disabled={busy || uploading}>
          {missing ? missingLabels[missing] : submitLabel}
        </button>
      </div>
    </form>
  )
}

export default PunchForm
