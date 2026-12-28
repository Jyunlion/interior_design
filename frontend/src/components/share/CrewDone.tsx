import { useState, type FormEvent } from 'react'
import type { ShareCrew, ShareCrewPhotoItem, ShareView } from '../../api/types.ts'
import { crewChecklist } from '../../lib/crewWork.ts'
import { formatDateTime, todayInTaipei } from '../../lib/format.ts'
import { placedName } from '../../lib/itemSpaces.ts'
import { doneWarning } from '../../lib/crewDoneWarning.ts'
import ErrorText from '../ErrorText.tsx'
import PhotoUploader from '../PhotoUploader.tsx'
import UnfinishedWork from '../UnfinishedWork.tsx'
import CrewLeftover from './CrewLeftover.tsx'
import CrewMissingPhotos from './CrewMissingPhotos.tsx'
import { crewPhotoListId, openFold } from '../../lib/openFold.ts'
import ShareFold from './ShareFold.tsx'
import { OwnHandoff } from './CrewHandoffs.tsx'
import OwnPhotoGrid from './OwnPhotoGrid.tsx'
import { missingNameError, useSignerField } from '../../lib/signerName.ts'
import SignerNameField from './SignerNameField.tsx'
import { crewShareApi } from '../../api/crewShare.ts'
import { sharePhotoUrl } from '../../api/shareUrls.ts'
import { errorMessage } from '../../api/request.ts'

const maxPhotos = 10
const maxHandoffPhotos = 3

export type FinishTone = 'main' | 'second' | 'quiet'

const toneClasses: Record<FinishTone, string> = { main: 'button--primary button--large', second: 'button--secondary', quiet: 'button--quiet' }

type Props = { token: string; crew: ShareCrew; onUpdated: (view: ShareView) => void; tone?: FinishTone; onFinished?: () => void; missingPhotos?: ShareCrewPhotoItem[]; photosUploading?: boolean }

const noItems: ShareCrewPhotoItem[] = []

function CrewDone({ token, crew, onUpdated, tone = 'quiet', onFinished, missingPhotos = noItems, photosUploading = false }: Props) {
  const [open, setOpen] = useState(false)
  const [photoIds, setPhotoIds] = useState<number[]>(crew.photoIds)
  const [note, setNote] = useState('')
  const signer = useSignerField()
  const name = signer.name
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [asking, setAsking] = useState(false)
  const [missingReason, setMissingReason] = useState('')
  const [photosPending, setPhotosPending] = useState(0)
  const [handoffNote, setHandoffNote] = useState('')
  const [handoffPhotoIds, setHandoffPhotoIds] = useState<number[]>(crew.handoff?.photoIds ?? [])
  const [handoffPending, setHandoffPending] = useState(0)
  const [unfinished, setUnfinished] = useState<ReadonlySet<string>>(new Set())
  const checklist = crewChecklist(crew.work.items)

  function toggle(key: string, done: boolean) {
    setUnfinished((current) => {
      const next = new Set(current)
      if (done) {
        next.delete(key)
      } else {
        next.add(key)
      }
      return next
    })
  }

  if (crew.doneAt) {
    return (
      <section className="stack">
        <p className="notice notice--done">
          {crew.doneBy} 已於 {formatDateTime(crew.doneAt)} 回報完工
        </p>
        <UnfinishedWork items={crew.unfinished} />
        <CrewLeftover token={token} crew={crew} onUpdated={onUpdated} />
      </section>
    )
  }

  if (!open) {
    return (
      <button
        type="button"
        className={`button button--block no-print ${toneClasses[tone]}`}
        onClick={() => setOpen(true)}
      >
        {tone === 'quiet' ? '已經做完了？回報完工' : '做完了，回報完工'}
      </button>
    )
  }

  const caution = doneWarning(crew, todayInTaipei())
  const photosMissing = missingPhotos.length > 0

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!name.trim()) {
      setError(missingNameError(signer))
      return
    }
    if (caution || missingPhotos.length > 0) {
      setError('')
      setAsking(true)
      return
    }
    void submit()
  }

  function stepBack() {
    setAsking(false)
    if (photosMissing) {
      openFold(crewPhotoListId)
    }
  }

  async function submit() {
    setBusy(true)
    try {
      onUpdated(await crewShareApi.reportCrewDone(token, {
          name: name.trim(),
          note: note.trim(),
          photoIds,
          unfinishedItemKeys: checklist.filter((item) => unfinished.has(item.key)).map((item) => item.key),
          handoffNote: handoffNote.trim(),
          handoffPhotoIds,
          ...(photosMissing && { photosMissingReason: missingReason.trim() }),
        }),)
      signer.remember(name)
      setAsking(false)
      if (unfinished.size === 0) {
        onFinished?.()
      }
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="stack card no-print" onSubmit={handleSubmit} aria-label="完工回報">
      <h2>完工回報</h2>
      <PhotoUploader
        onPendingChange={setPhotosPending}
        upload={(file) => crewShareApi.uploadCrewPhoto(token, file)}
        srcFor={(id) => sharePhotoUrl(token, id)}
        photoIds={photoIds}
        onChange={(change) => setPhotoIds((ids) => change(ids).slice(0, maxPhotos))}
        full={photoIds.length >= maxPhotos}
        addLabel={`拍照或選照片（最多 ${maxPhotos} 張）`}
        alt="完工照片"
      />
      {checklist.length > 0 && (
        <fieldset className="crew-checklist">
          <legend>施工項目做完了嗎？</legend>
          <p className="hint">沒做完的請取消勾選。</p>
          <ul className="group">
            {checklist.map((item) => (
              <li key={item.key} className="group__item">
                <label className="checkbox">
                  <input type="checkbox" checked={!unfinished.has(item.key)} onChange={(event) => toggle(item.key, event.target.checked)} />
                  <span>
                    {placedName(item)}
                    {item.changeOrderNumber > 0 && <span className="muted">（變更單 #{item.changeOrderNumber}）</span>}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
      )}
      <label className="field">
        <span>說明（選填）</span>
        <textarea className="input" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="例：管線已試壓，明天可以封板" />
      </label>
      <fieldset className="crew-handoff-field">
        <legend>給下一個工種的話（選填）</legend>
        <p className="hint">下一個進場的師傅看得到。</p>
        <textarea
          className="input"
          rows={3}
          maxLength={500}
          aria-label="給下一個工種的話"
          value={handoffNote}
          onChange={(e) => setHandoffNote(e.target.value)}
          placeholder="例：浴室牆面離地 30 公分有冷熱水管，鑽孔請避開"
        />
        <PhotoUploader
          onPendingChange={setHandoffPending}
          upload={(file) => crewShareApi.uploadCrewHandoffPhoto(token, file)}
          srcFor={(id) => sharePhotoUrl(token, id)}
          photoIds={handoffPhotoIds}
          onChange={(change) => setHandoffPhotoIds((ids) => change(ids).slice(0, maxHandoffPhotos))}
          full={handoffPhotoIds.length >= maxHandoffPhotos}
          addLabel={`拍管線位置（最多 ${maxHandoffPhotos} 張）`}
          alt="交接照片"
        />
      </fieldset>
      <SignerNameField field={signer} />
      <ErrorText message={error} />
      {asking ? (
        <div className="notice notice--warning stack" role="alertdialog" aria-label="確認回報完工">
          {caution && <strong>{caution}</strong>}
          {photosMissing && <CrewMissingPhotos items={missingPhotos} reason={missingReason} onReason={setMissingReason} />}
          <div className="button-row button-row--split">
            <button type="button" className="button button--secondary" onClick={stepBack}>
              {photosMissing ? '先去拍' : '先不要'}
            </button>
            <button type="button" className="button button--primary button--large" disabled={busy || (photosMissing && !missingReason.trim())} onClick={() => void submit()}>
              確定回報
            </button>
          </div>
        </div>
      ) : (
        <div className="button-row button-row--split">
          <button type="button" className="button button--secondary" onClick={() => setOpen(false)}>
            取消
          </button>
          <button type="submit" className="button button--primary button--large" disabled={busy || photosPending > 0 || handoffPending > 0 || photosUploading}>
            送出完工回報
          </button>
        </div>
      )}
    </form>
  )
}

export function CrewDoneReport({ token, crew, onUpdated }: Pick<Props, 'token' | 'crew' | 'onUpdated'>) {
  const photoIds = [...crew.photoIds, ...(crew.handoff?.photoIds ?? [])]
  if (!crew.doneAt || (!crew.doneNote && photoIds.length === 0 && !crew.handoff)) {
    return null
  }
  const removableIds = crew.removablePhotoIds ?? []
  const locked = photoIds.some((id) => !removableIds.includes(id))
  return (
    <ShareFold id="crew-done-report-title" title="我回報的內容" meta={photoIds.length > 0 ? `${photoIds.length} 張照片` : ''}>
      {crew.doneNote && <p className="pre-wrap">{crew.doneNote}</p>}
      <OwnPhotoGrid token={token} photoIds={crew.photoIds} removableIds={removableIds} name="完工照片" onUpdated={onUpdated} />
      {crew.handoff && <OwnHandoff token={token} handoff={crew.handoff} removableIds={removableIds} onUpdated={onUpdated} />}
      {locked && <p className="hint">{removableIds.length > 0 ? '沒有「刪除」的照片，' : ''}設計師已經確認或用到，拍錯了請 LINE 設計師。</p>}
    </ShareFold>
  )
}

export default CrewDone
