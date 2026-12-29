import { useEffect, useState, type FormEvent } from 'react'
import type { PhotoCaptions } from '../../api/types.ts'
import type { KeptForm } from '../../lib/keptForm.ts'
import { joinsLog, logOfDay, photoOnlySummary, type QuickNote, writtenCaptions } from '../../lib/quickLog.ts'
import { crewPrefillLines, crewsAlreadyThere } from '../../lib/schedule.ts'
import { useLoaded } from '../../lib/useLoaded.ts'
import ErrorText from '../ErrorText.tsx'
import ConcealedFold from '../sitelog/ConcealedFold.tsx'
import LogCrews from '../sitelog/LogCrews.tsx'
import LogPhotos from '../sitelog/LogPhotos.tsx'
import LogWords from '../sitelog/LogWords.tsx'
import { casePageApi } from '../../api/casePage.ts'
import { formatDay } from '../../lib/dateText.ts'
import { crewsOnDay } from '../../lib/crewsOnDay.ts'
import SeenBy from '../SeenBy.tsx'

type Props = {
  target: { id: number; name: string }
  day: string
  today: string
  kept: KeptForm<QuickNote>
  submitLabel: string
  onSubmit: () => Promise<boolean>
}

function QuickLogForm({ target, day, today, kept, submitLabel, onSubmit }: Props) {
  const [summary, setSummary] = useState(kept.initial?.summary ?? '')
  const [concealedWork, setConcealedWork] = useState(kept.initial?.concealedWork ?? false)
  const [photoIds, setPhotoIds] = useState<number[]>(kept.initial?.photoIds ?? [])
  const [captions, setCaptions] = useState<PhotoCaptions>(kept.initial?.captions ?? {})
  const [corrected, setCorrected] = useState<{ of: number; crews: string[] } | null>(kept.initial?.crews ? { of: target.id, crews: kept.initial.crews } : null)
  const [photosPending, setPhotosPending] = useState(kept.waiting)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const logs = useLoaded(`site-logs:${target.id}`, () => casePageApi.listSiteLogs(target.id))
  const schedule = useLoaded(`schedule:${target.id}`, () => casePageApi.listCaseSchedule(target.id))
  const progressLink = useLoaded(`progress-link:${target.id}`, async () => (await casePageApi.listCaseAppointments(target.id)).progressToken)
  const sameDayLog = logOfDay(logs.value ?? [], day)
  const crews = crewsOnDay(schedule.value ?? [], day)
  const onSite = crewPrefillLines(schedule.value ?? [], day)
  const own = corrected?.of === target.id ? corrected.crews : null
  const there = own ?? (kept.initial ? [] : crewsAlreadyThere(schedule.value ?? [], day, today))
  const recordedCrews = own || (schedule.value && !kept.initial && (day >= today || there.length > 0)) ? JSON.stringify(there) : ''

  useEffect(
    () => kept.keep({ ...kept.initial, summary, concealedWork, photoIds, captions: writtenCaptions(captions, photoIds), ...(recordedCrews && { crews: JSON.parse(recordedCrews) as string[] }) }, photosPending),
    [kept, summary, concealedWork, photoIds, captions, recordedCrews, photosPending],
  )

  const photos = photoIds.length + photosPending
  const blank = summary.trim() === '' && photos === 0 && !kept.initial?.stopReason

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (busy) {
      return
    }
    if (concealedWork && photos === 0) {
      setError('隱蔽工程請至少拍一張照片')
      return
    }
    setError('')
    setBusy(true)
    await onSubmit()
    setBusy(false)
  }

  return (
    <form className="card stack" onSubmit={handleSubmit}>
      {day !== today && <p className="notice">{formatDay(day)}的日誌</p>}
      <LogPhotos photoIds={photoIds} onChange={setPhotoIds} captions={captions} onCaptions={setCaptions} onPendingChange={setPhotosPending} {...kept.photos} />
      <LogWords day={day} today={today} summary={summary} trades={crews.map((crew) => crew.trade)} photos={photos} placeholder={sameDayLog ? '可不填' : `可不填，會存成「${photoOnlySummary}」`} onChange={setSummary} />
      {(onSite.length > 0 || there.length > 0) && <LogCrews onSite={onSite} crews={there} onChange={(next) => setCorrected({ of: target.id, crews: next })} />}
      <ConcealedFold crews={crews} schedule={schedule.value ?? []} day={day} concealed={concealedWork} onConcealed={setConcealedWork} />
      {progressLink.value && <p className="hint">這篇日誌<SeenBy who="client" /></p>}
      {sameDayLog && <p className="hint">{joinsLog(sameDayLog, day === today)}</p>}
      <ErrorText message={error} reveal />
      <div className="button-row button-row--split">
        <button type="submit" className="button button--primary" aria-busy={busy} disabled={busy || blank}>
          {submitLabel}
        </button>
      </div>
    </form>
  )
}

export default QuickLogForm
