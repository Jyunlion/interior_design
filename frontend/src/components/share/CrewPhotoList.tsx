import { useCallback, useState } from 'react'
import { api, sharePhotoUrl, thumbUrl } from '../../api/client.ts'
import type { ShareCrewPhotoItem } from '../../api/types.ts'
import { maxPhotosPerItem, missingPhotoItems } from '../../lib/photoLists.ts'
import DeleteConfirm from '../DeleteConfirm.tsx'
import PhotoUploader from '../PhotoUploader.tsx'
import { crewPhotoListId } from '../../lib/openFold.ts'
import ShareFold from './ShareFold.tsx'
import type { CrewPhotoItems } from './useCrewPhotoItems.ts'
import '../../styles/crew-photo-list.css'

type RowProps = { token: string; item: ShareCrewPhotoItem; photos: CrewPhotoItems }

function PhotoItemRow({ token, item, photos }: RowProps) {
  const [deleting, setDeleting] = useState<number | null>(null)
  const { setPending } = photos
  const itemId = item.id
  const trackPending = useCallback((count: number) => setPending(itemId, count), [setPending, itemId])
  const taken = item.photoIds.length

  function photoName(photoId: number): string {
    return taken > 1 ? `${item.name}第 ${item.photoIds.indexOf(photoId) + 1} 張照片` : `${item.name}照片`
  }

  async function remove(photoId: number) {
    await photos.remove(item.id, photoId)
    setDeleting(null)
  }

  return (
    <li className="crew-photo-item">
      <span className="crew-photo-item__name">
        {item.name}
        <span className={`crew-photo-item__state${taken > 0 ? ' crew-photo-item__state--taken' : ''}`}>{taken > 0 ? `✓ 已拍 ${taken} 張` : '還沒拍'}</span>
      </span>
      <PhotoUploader
        upload={(file) => api.uploadCrewPhotoItemPhoto(token, item.id, file)}
        onUploaded={(photoId) => photos.add(item.id, photoId)}
        onPendingChange={trackPending}
        disabled={taken >= maxPhotosPerItem}
        addLabel={taken > 0 ? '再拍' : '拍照'}
        inputLabel={`拍照：${item.name}`}
        waitingAction="回報完工"
      />
      {taken > 0 && (
        <div className="photo-grid">
          {item.photoIds.map((id) => (
            <figure key={id} className="photo-grid__item">
              <a href={sharePhotoUrl(token, id)} target="_blank" rel="noreferrer">
                <img src={thumbUrl(sharePhotoUrl(token, id))} alt={photoName(id)} loading="lazy" />
              </a>
              {photos.removable(item, id) && (
                <button type="button" className="button button--small button--danger-text" aria-label={`刪除${photoName(id)}`} onClick={() => setDeleting(id)}>
                  刪除
                </button>
              )}
            </figure>
          ))}
        </div>
      )}
      {deleting !== null && item.photoIds.includes(deleting) && (
        <div className="crew-photo-item__more">
          <DeleteConfirm
            key={deleting}
            label={photoName(deleting)}
            consequence={taken === 1 ? '這一項會變回「還沒拍」，請重拍。' : ''}
            onDelete={() => remove(deleting)}
            onCancel={() => setDeleting(null)}
          />
        </div>
      )}
    </li>
  )
}

type Props = { token: string; photos: CrewPhotoItems; done: boolean; started: boolean; open: boolean }

function CrewPhotoList({ token, photos, done, started, open }: Props) {
  const { items } = photos
  const missing = missingPhotoItems(items).length
  if (items.length === 0) {
    return null
  }
  return (
    <ShareFold id={crewPhotoListId} title="封起來前要拍" meta={missing > 0 ? `還差 ${missing} 項` : '都拍好了'} metaTone={missing > 0 && (started || done) ? 'danger' : undefined} open={open} className="no-print">
      <ul className="crew-photo-items">
        {items.map((item) => (
          <PhotoItemRow key={item.id} token={token} item={item} photos={photos} />
        ))}
      </ul>
    </ShareFold>
  )
}

export default CrewPhotoList
