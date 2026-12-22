import { useCallback, useState } from 'react'
import { api, errorMessage, sharePhotoUrl, thumbUrl } from '../../api/client.ts'
import type { ShareCrewPhotoItem } from '../../api/types.ts'
import { maxPhotosPerItem, missingPhotoItems } from '../../lib/photoLists.ts'
import ErrorText from '../ErrorText.tsx'
import PhotoUploader from '../PhotoUploader.tsx'
import { crewPhotoListId } from './crewPhotoListId.ts'
import ShareFold from './ShareFold.tsx'
import type { CrewPhotoItems } from './useCrewPhotoItems.ts'
import '../../styles/crew-photo-list.css'

type RowProps = { token: string; item: ShareCrewPhotoItem; photos: CrewPhotoItems; removable: boolean }

function PhotoItemRow({ token, item, photos, removable }: RowProps) {
  const [error, setError] = useState('')
  const [removing, setRemoving] = useState(false)
  const { setPending } = photos
  const itemId = item.id
  const trackPending = useCallback((count: number) => setPending(itemId, count), [setPending, itemId])
  const taken = item.photoIds.length

  async function remove(photoId: number) {
    setRemoving(true)
    try {
      await photos.remove(item.id, photoId)
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setRemoving(false)
    }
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
                <img src={thumbUrl(sharePhotoUrl(token, id))} alt={`${item.name}照片`} loading="lazy" />
              </a>
              {removable && photos.justTaken(item, id) && (
                <button type="button" className="button button--small button--danger-text" disabled={removing} aria-label={`移除${item.name}照片`} onClick={() => void remove(id)}>
                  移除
                </button>
              )}
            </figure>
          ))}
        </div>
      )}
      {error && (
        <div className="crew-photo-item__more">
          <ErrorText message={error} />
        </div>
      )}
    </li>
  )
}

type Props = { token: string; photos: CrewPhotoItems; done: boolean; open: boolean }

function CrewPhotoList({ token, photos, done, open }: Props) {
  const { items } = photos
  const missing = missingPhotoItems(items).length
  const [unfolded, setUnfolded] = useState(false)
  if (open && missing > 0 && !unfolded) {
    setUnfolded(true)
  }
  if (items.length === 0) {
    return null
  }
  return (
    <ShareFold id={crewPhotoListId} title="封起來前要拍" meta={missing > 0 ? `還差 ${missing} 項` : '都拍好了'} open={unfolded} className="no-print">
      <ul className="crew-photo-items">
        {items.map((item) => (
          <PhotoItemRow key={item.id} token={token} item={item} photos={photos} removable={!done} />
        ))}
      </ul>
    </ShareFold>
  )
}

export default CrewPhotoList
