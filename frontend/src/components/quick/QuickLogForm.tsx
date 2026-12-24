import { useEffect, useState, type FormEvent } from 'react'
import { api } from '../../api/client.ts'
import type { SiteLog } from '../../api/types.ts'
import type { KeptForm } from '../../lib/keptForm.ts'
import { useOnline } from '../../lib/network.ts'
import { appendPhrase } from '../../lib/phrases.ts'
import { logOfDay, photoOnlySummary, type QuickNote } from '../../lib/quickLog.ts'
import { crewsOnDay, formatDay } from '../../lib/schedule.ts'
import { useLoaded } from '../../lib/useLoaded.ts'
import { useWhenLoaded } from '../../lib/useWhenLoaded.ts'
import ErrorText from '../ErrorText.tsx'
import PhotoUploader from '../PhotoUploader.tsx'
import PhrasePicker from '../PhrasePicker.tsx'

type Props = {
  target: { id: number; name: string }
  day: string
  today: string
  kept: KeptForm<QuickNote>
  onSubmit: (note: QuickNote) => Promise<boolean>
}

function addedTo(log: SiteLog, sameDay: boolean): string {
  return `會加進${sameDay ? '今天' : '那天'}已有的日誌：「${log.summary.split('\n')[0]}」`
}

function QuickLogForm({ target, day, today, kept, onSubmit }: Props) {
  const [summary, setSummary] = useState(kept.initial?.summary ?? '')
  const [concealedWork, setConcealedWork] = useState(kept.initial?.concealedWork ?? false)
  const [photoIds, setPhotoIds] = useState<number[]>(kept.initial?.photoIds ?? [])
  const [photosPending, setPhotosPending] = useState(kept.waiting)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const online = useOnline()
  const logs = useLoaded(`site-logs:${target.id}`, () => api.listSiteLogs(target.id))
  const schedule = useLoaded(`schedule:${target.id}`, () => api.listCaseSchedule(target.id))
  const sameDayLog = logOfDay(logs.value ?? [], day)
  const crews = crewsOnDay(schedule.value ?? [], day)

  useEffect(() => kept.keep({ summary, concealedWork, photoIds }, photosPending), [kept, summary, concealedWork, photoIds, photosPending])

  async function store() {
    setBusy(true)
    await onSubmit({ summary, concealedWork, photoIds })
    setBusy(false)
  }

  const saving = useWhenLoaded([{ phase: photosPending === 0 && online ? 'ready' : 'loading', reload: () => undefined }], () => void store())
  const blank = summary.trim() === '' && photoIds.length + photosPending === 0

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (busy) {
      return
    }
    if (concealedWork && photoIds.length + photosPending === 0) {
      setError('隱蔽工程請至少拍一張照片')
      return
    }
    setError('')
    saving.start()
  }

  return (
    <form className="card stack" onSubmit={handleSubmit}>
      {day !== today && <p className="notice">{formatDay(day)}的日誌</p>}
      <PhotoUploader photoIds={photoIds} onChange={setPhotoIds} onPendingChange={setPhotosPending} addLabel={photoIds.length + photosPending > 0 ? '再加照片' : '加入照片'} waitingAction="存進系統" {...kept.photos} />
      <label className="field">
        <span>今日施工內容</span>
        <textarea className="input" rows={2} value={summary} placeholder={sameDayLog ? '可不填' : `可不填，會存成「${photoOnlySummary}」`} onChange={(event) => setSummary(event.target.value)} />
      </label>
      <PhrasePicker preferredTrades={crews.map((crew) => crew.trade)} onPick={(phrase) => setSummary((current) => appendPhrase(current, phrase))} />
      <label className="checkbox">
        <input type="checkbox" checked={concealedWork} onChange={(event) => setConcealedWork(event.target.checked)} />
        隱蔽工程（水電配管、防水等封板前）
      </label>
      {sameDayLog && <p className="hint">{addedTo(sameDayLog, day === today)}</p>}
      <ErrorText message={error} reveal />
      <div className="button-row button-row--split">
        <button type="submit" className="button button--primary" aria-busy={busy || saving.waiting} disabled={busy || saving.waiting || blank}>
          {saving.waiting ? (online ? '照片傳好就自動儲存' : '連上網路就自動儲存') : busy ? '儲存中…' : `存到 ${target.name}`}
        </button>
      </div>
    </form>
  )
}

export default QuickLogForm
