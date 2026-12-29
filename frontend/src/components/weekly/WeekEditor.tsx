import { useState } from 'react'
import type { WeeklyPhotoChoice, WeeklyReport, WeeklyReportPhoto } from '../../api/types.ts'
import { monthDay } from '../../lib/dateText.ts'
import { weekHeading } from '../../lib/weekStory.ts'
import { startingReport, type WeekDesk, weekFacts } from '../../lib/weekDesk.ts'
import { maxCaptionLength, maxLinesLength, maxProgressLength, maxReportPhotos, maxWordsLength, photoFor, wordChoices } from '../../lib/weeklyDraft.ts'
import { useKeepTyping } from '../../lib/unsavedEdits.ts'
import { useSingleRun } from '../../lib/useSingleRun.ts'
import { useUndoableRemoval } from '../../lib/useUndoableRemoval.ts'
import ActionBar from '../ActionBar.tsx'
import ErrorText from '../ErrorText.tsx'
import WeekPhotos from '../share/WeekPhotos.tsx'
import UndoNotice from '../UndoNotice.tsx'
import WeekField from './WeekField.tsx'
import WeekPhotoSheet from './WeekPhotoSheet.tsx'
import { photoUrl } from '../../api/fileUrls.ts'
import { errorMessage } from '../../api/request.ts'

type Props = { desk: WeekDesk; onOpen: (photoId: number) => void; onSend: (report: WeeklyReport) => Promise<void> }

type ToolsProps = {
  photo: WeeklyReportPhoto
  index: number
  count: number
  choice?: WeeklyPhotoChoice
  onChange: (photo: WeeklyReportPhoto) => void
  onMove: (by: -1 | 1) => void
  onSwap: () => void
  onRemove: () => void
}

function PhotoTools({ photo, index, count, choice, onChange, onMove, onSwap, onRemove }: ToolsProps) {
  const name = `照片 ${index + 1}`
  return (
    <div className="week-tools">
      <input className="ink-input" value={photo.caption ?? ''} maxLength={maxCaptionLength} placeholder="這是哪裡？可不填" aria-label={`${name}的說明`} onChange={(event) => onChange({ ...photo, caption: event.target.value })} />
      <div className="reveal-cue reveal-cue--start week-tools__cue">
        <div className="week-tools__row reveal">
          <button type="button" className="button button--quiet button--small" aria-label={`換一張：${name}`} onClick={onSwap}>
            換一張
          </button>
          {count > 1 && (
            <>
              <button type="button" className="button button--quiet button--small week-tools__step" aria-label={`${name}往前移`} disabled={index === 0} onClick={() => onMove(-1)}>
                ‹
              </button>
              <button type="button" className="button button--quiet button--small week-tools__step" aria-label={`${name}往後移`} disabled={index === count - 1} onClick={() => onMove(1)}>
                ›
              </button>
            </>
          )}
          <button type="button" className="button button--danger-text button--small week-tools__remove" aria-label={`拿掉${name}`} onClick={onRemove}>
            拿掉
          </button>
        </div>
      </div>
      {choice?.beforePhotoId && (
        <button type="button" className={`chip-link${photo.beforePhotoId ? ' chip-link--active' : ''}`} aria-pressed={Boolean(photo.beforePhotoId)} onClick={() => onChange({ ...photoFor(choice, !photo.beforePhotoId), caption: photo.caption })}>
          跟 {monthDay(choice.beforeTakenOn ?? '')} 對照
        </button>
      )}
    </div>
  )
}

const adding = -1

function WeekEditor({ desk, onOpen, onSend }: Props) {
  const { weekly, caseData } = desk
  const [start] = useState(() => startingReport(desk))
  const [report, setReport] = useState(start)
  const [choosing, setChoosing] = useState<number | null>(null)
  const [error, setError] = useState('')
  const { busy, run } = useSingleRun()
  const { photos } = report
  const setPhotos = (next: WeeklyReportPhoto[]) => setReport((current) => ({ ...current, photos: next }))
  const removal = useUndoableRemoval(photos, setPhotos)
  const words = wordChoices(weekFacts(desk))
  const { week, days } = weekHeading(report)
  const empty = photos.length === 0 && [report.words, report.done, report.coming].every((text) => text.trim() === '')

  function change(fields: Partial<WeeklyReport>) {
    setReport((current) => ({ ...current, ...fields }))
  }

  async function send(): Promise<boolean> {
    let sent = false
    await run(async () => {
      try {
        await onSend(report)
        sent = true
      } catch (failure) {
        setError(errorMessage(failure))
      }
    })
    return sent
  }

  const { form, submit } = useKeepTyping({ value: report, saved: start, what: '本週進度', save: send })

  function pick(choice: WeeklyPhotoChoice) {
    const photo = photoFor(choice, false)
    removal.forget()
    setPhotos(choosing === adding || choosing === null ? [...photos, photo] : photos.with(choosing, photo))
    setChoosing(null)
  }

  function move(index: number, by: -1 | 1) {
    setPhotos(photos.with(index, photos[index + by]).with(index + by, photos[index]))
  }

  return (
    <form ref={form} className="week-edit" onSubmit={(event) => void submit(event)}>
      <div className="week-edit__photos">
        <WeekPhotos
          label={`${week}的照片`}
          photos={photos}
          photoSrc={photoUrl}
          onOpen={onOpen}
          under={(photo, index) => (
            <PhotoTools
              photo={photo}
              index={index}
              count={photos.length}
              choice={weekly.photos.find(({ photoId }) => photoId === photo.photoId)}
              onChange={(next) => setPhotos(photos.with(index, next))}
              onMove={(by) => move(index, by)}
              onSwap={() => setChoosing(index)}
              onRemove={() => removal.remove(photo, `照片 ${index + 1}`)}
            />
          )}
          last={
            photos.length < maxReportPhotos && (
              <button type="button" className="week-add" onClick={() => setChoosing(adding)}>
                ＋ 加照片
              </button>
            )
          }
        />
        <UndoNotice removal={{ ...removal, done: '已拿掉' }} />
      </div>
      <div className="week-story__text">
        <p className="week-story__when">
          <strong>{week}</strong> <span>{days}</span>
        </p>
        <textarea className="ink-input week-edit__words" value={report.words} maxLength={maxWordsLength} rows={2} placeholder="給業主的一句話" aria-label="給業主的一句話" onChange={(event) => change({ words: event.target.value.replaceAll('\n', '') })} />
        {words.length > 1 && (
          <button type="button" className="button button--quiet button--small week-edit__reword" onClick={() => change({ words: words[(words.indexOf(report.words) + 1) % words.length] })}>
            換一句
          </button>
        )}
        <WeekField title="進度" value={report.progress} max={maxProgressLength} placeholder="不寫就不顯示" onChange={(progress) => change({ progress: progress.replaceAll('\n', '') })} />
        <WeekField title="這週" value={report.done} max={maxLinesLength} placeholder="一行一件事" onChange={(done) => change({ done })} />
        <WeekField title="接下來" value={report.coming} max={maxLinesLength} placeholder="一行一件事" onChange={(coming) => change({ coming })} />
        <WeekField title="請您幫忙" value={report.asks} max={maxLinesLength} placeholder="沒有就不顯示" onChange={(asks) => change({ asks })} />
      </div>
      <ErrorText reveal message={error} />
      <ActionBar>
        <button type="submit" className="button button--primary" disabled={busy || empty} aria-busy={busy}>
          {busy ? '處理中…' : '傳給業主'}
        </button>
      </ActionBar>
      {choosing !== null && (
        <WeekPhotoSheet caseId={caseData.id} choices={weekly.photos} crewPhotos={weekly.crewPhotos} from={report.from} today={report.to} used={photos.map(({ photoId }) => photoId)} onPick={pick} onClose={() => setChoosing(null)} />
      )}
    </form>
  )
}

export default WeekEditor
