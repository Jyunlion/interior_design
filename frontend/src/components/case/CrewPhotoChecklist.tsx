import { useEffect, useRef } from 'react'
import { deleteThenReload } from '../../lib/deleteThenReload.ts'
import ProposalDelete from '../ProposalDelete.tsx'
import { useLocation } from 'react-router'
import type { CrewAssignment, CrewPhotoItem } from '../../api/types.ts'
import { maxPhotosPerItem, missingPhotoItems, photoListAnchor } from '../../lib/photoLists.ts'
import { revealWhenSettled } from '../../lib/reveal.ts'
import PhotoUploader from '../PhotoUploader.tsx'
import CrewPhotoAnswer from './CrewPhotoAnswer.tsx'
import '../../styles/crew-photo-list.css'
import { photosApi } from '../../api/photos.ts'
import { visitsApi } from '../../api/visits.ts'
import { photoUrl, thumbUrl } from '../../api/fileUrls.ts'

type RunAction = (action: () => Promise<unknown>) => Promise<boolean>

type RowProps = { caseId: number; item: CrewPhotoItem; run: RunAction }

function stateText(item: CrewPhotoItem): string {
  if (item.photoIds.length > 0) {
    return `✓ ${item.photoIds.length} 張`
  }
  if (item.waived) {
    return '這次不用拍'
  }
  if (item.answer) {
    return `師傅說「${item.answer}」`
  }
  return item.askedAgain ? '還沒拍，已請師傅補拍' : '還沒拍'
}

function ChecklistRow({ caseId, item, run }: RowProps) {
  const taken = item.photoIds.length

  async function upload(file: File) {
    const photo = await photosApi.uploadPhoto(caseId, file)
    await visitsApi.addPhotoItemPhotos(item.id, [photo.id])
    return photo
  }

  return (
    <li className={`crew-photo-item crew-photo-item--editable${item.waived ? ' crew-photo-item--waived' : ''}`}>
      <span className="crew-photo-item__name">
        {item.name}
        <span className={`crew-photo-item__state${taken > 0 ? ' crew-photo-item__state--taken' : ''}`}>{stateText(item)}</span>
      </span>
      {!item.waived && (
        <PhotoUploader upload={upload} onUploaded={() => void run(() => Promise.resolve())} full={taken >= maxPhotosPerItem} addLabel="加照片" inputLabel={`加照片：${item.name}`} waitingAction="離開" />
      )}
      {taken > 0 && (
        <div className="photo-grid">
          {item.photoIds.map((id) => (
            <figure key={id} className="photo-grid__item">
              <a href={photoUrl(id)} target="_blank" rel="noreferrer">
                <img src={thumbUrl(photoUrl(id))} alt={`${item.name}照片`} loading="lazy" />
              </a>
              <ProposalDelete label={`${item.name}照片`} action="移除" actionLabel={`移除${item.name}照片`} onDelete={deleteThenReload(run, () => visitsApi.removePhotoItemPhoto(item.id, id))} />
            </figure>
          ))}
        </div>
      )}
      {taken === 0 && (
        <button type="button" className="button button--quiet button--small crew-photo-item__waive" aria-label={`${item.waived ? '改回要拍' : '不用拍'}：${item.name}`} onClick={() => void run(() => visitsApi.setPhotoItemWaived(item.id, !item.waived))}>
          {item.waived ? '改回要拍' : '不用拍'}
        </button>
      )}
    </li>
  )
}

function CrewPhotoChecklist({ assignment, run }: { assignment: CrewAssignment; run: RunAction }) {
  const items = assignment.photoItems ?? []
  const fold = useRef<HTMLDetailsElement>(null)
  const { hash, key } = useLocation()
  const anchor = photoListAnchor(assignment.id)

  useEffect(() => {
    if (hash === `#${anchor}` && fold.current) {
      fold.current.open = true
      return revealWhenSettled(fold.current)
    }
  }, [hash, key, anchor])

  if (items.length === 0) {
    return null
  }
  const missing = missingPhotoItems(items)
  const answered = missing.some((item) => item.answer)
  const wanted = items.filter((item) => !item.waived || item.photoIds.length > 0).length
  return (
    <>
      <CrewPhotoAnswer assignment={assignment} onChanged={() => void run(() => Promise.resolve())} />
      <details ref={fold} id={anchor} className="crew-photo-checklist">
        <summary>
          封起來前要拍 {wanted - missing.length}/{wanted}
          {missing.length > 0 && <span className="muted">・還缺 {missing.map((item) => item.name).join('、')}</span>}
        </summary>
        {assignment.photosMissingReason && !answered && missing.length > 0 && <p className="notice notice--warning pre-wrap">師傅沒拍的原因：{assignment.photosMissingReason}</p>}
        <ul className="crew-photo-items">
          {items.map((item) => (
            <ChecklistRow key={item.id} caseId={assignment.caseId} item={item} run={run} />
          ))}
        </ul>
        <p className="hint">業主看不到；要給業主看，寫日誌時按「帶入」。</p>
      </details>
    </>
  )
}

export default CrewPhotoChecklist
