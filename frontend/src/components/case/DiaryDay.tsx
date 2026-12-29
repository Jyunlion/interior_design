import { useState } from 'react'
import { Link } from 'react-router'
import type { SiteLog } from '../../api/types.ts'
import { screenUrl } from '../../lib/photoSizes.ts'
import { diaryText } from '../../lib/siteDiary.ts'
import { siteLogAnchor } from '../../lib/siteLogs.ts'
import { stopReasonLabel } from '../../lib/stopDays.ts'
import { useCameIntoView } from '../../lib/useCameIntoView.ts'
import type { KeptPhotos } from '../../lib/useKeptPhotos.ts'
import DimensionedImage from '../DimensionedImage.tsx'
import KeepPhoto, { KeepPhotoNotice } from '../KeepPhoto.tsx'
import { photoUrl, thumbUrl } from '../../api/fileUrls.ts'
import { formatDay } from '../../lib/dateText.ts'

type Props = { log: SiteLog; crews: string[]; kept: KeptPhotos; seenByClient: string; first?: boolean; onOpen: (photoId: number) => void }

const shownAtFirst = 4

function showSmaller(image: HTMLImageElement, small: string) {
  if (!image.src.endsWith(small)) {
    image.src = small
  }
}

function DiaryPhotos({ log, kept, first, onOpen }: Pick<Props, 'log' | 'kept' | 'first' | 'onOpen'>) {
  const [whole, setWhole] = useState(false)
  const [photos, inView] = useCameIntoView<HTMLDivElement>(Boolean(first))
  const count = log.photoIds.length
  const shown = whole ? log.photoIds : log.photoIds.slice(0, shownAtFirst)
  const hidden = count - shown.length
  return (
    <div ref={photos} className={`diary-photos diary-photos--${Math.min(shown.length, shownAtFirst + 1)}`}>
      {shown.map((id, index) => {
        const caption = log.captions?.[id]
        const url = photoUrl(id)
        const large = inView && (index === 0 || count === 2)
        return (
          <span key={id} className="keep-photo-spot">
            <button type="button" className="diary-photos__open" onClick={() => onOpen(id)}>
              <DimensionedImage
                photoId={id}
                src={large ? screenUrl(url) : thumbUrl(url)}
                alt={`${log.logDate} 施工照片`}
                loading={first ? 'eager' : 'lazy'}
                fetchPriority={first ? 'high' : undefined}
                style={large ? { backgroundImage: `url("${thumbUrl(url)}")` } : undefined}
                onError={(event) => showSmaller(event.currentTarget, thumbUrl(url))}
              />
              {caption && <span className="diary-photos__caption">{caption}</span>}
            </button>
            {hidden === 0 || index < shown.length - 1 ? (
              <KeepPhoto kept={kept} photoId={id} label={`${log.logDate} 照片 ${index + 1}`} />
            ) : (
              <button type="button" className="diary-photos__more" aria-label={`＋${hidden}，看 ${log.logDate} 全部 ${count} 張`} onClick={() => setWhole(true)}>
                ＋{hidden}
              </button>
            )}
          </span>
        )
      })}
    </div>
  )
}

function DiaryDay({ log, crews, kept, seenByClient, first, onOpen }: Props) {
  const text = diaryText(log)
  return (
    <li id={siteLogAnchor(log.id)} className={`diary-day reveal-row${log.concealedWork ? ' diary-day--concealed' : ''}`}>
      <div className="diary-day__head">
        <strong>{formatDay(log.logDate)}</strong>
        {log.concealedWork && <span className="badge badge--warning">隱蔽工程</span>}
        {log.stopReason && <span className="badge">停工：{stopReasonLabel(log.stopReason)}</span>}
        <Link className="button button--quiet button--small reveal-cue" to={`/cases/${log.caseId}/site-logs/${log.id}/edit`} aria-label={`編輯 ${log.logDate} 日誌`}>
          <span className="reveal">編輯</span>
        </Link>
      </div>
      {log.photoIds.length > 0 && <DiaryPhotos log={log} kept={kept} first={first} onOpen={onOpen} />}
      <div className="diary-day__words">
        <KeepPhotoNotice kept={kept} photoIds={log.photoIds} />
        {text && <p className="pre-wrap">{text}</p>}
        {(crews.length > 0 || seenByClient) && (
          <p className="diary-day__foot">
            {crews.length > 0 && <span>在場：{crews.join('、')}</span>}
            {seenByClient && <span>{seenByClient}</span>}
          </p>
        )}
      </div>
    </li>
  )
}

export default DiaryDay
