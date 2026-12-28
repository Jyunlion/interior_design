import type { ChangeEvent } from 'react'
import type { PhotoDimensions } from '../../api/types.ts'
import type { WaitingPhoto } from '../../lib/photoDimensions.ts'
import { isHandheld } from '../../lib/useCamera.ts'
import type { MeasurePhotos } from '../../lib/useMeasurePhotos.ts'
import { usePendingPhoto } from '../../lib/usePendingPhoto.ts'
import DimensionedImage from '../DimensionedImage.tsx'
import '../../styles/dimension-editor.css'
import { photoUrl, thumbUrl } from '../../api/fileUrls.ts'

type Props = { space: string; photos: PhotoDimensions[]; waiting: WaitingPhoto[]; measure: MeasurePhotos }

function WaitingTile({ photo, onOpen }: { photo: WaitingPhoto; onOpen: () => void }) {
  const url = usePendingPhoto(photo.draftId)
  return (
    <button type="button" className="measure-photo" aria-label={`${photo.space}照片，還沒上傳，${photo.lines.length} 條尺寸`} onClick={onOpen}>
      {url && <DimensionedImage src={url} alt="" lines={photo.lines} />}
      <span className="measure-photo__state">{photo.refused ? '沒傳成功' : '待上傳'}</span>
    </button>
  )
}

function PhotoStrip({ space, photos, waiting, measure }: Props) {
  function pick(event: ChangeEvent<HTMLInputElement>) {
    const [file] = event.target.files ?? []
    if (file) {
      void measure.add(file, space)
    }
    event.target.value = ''
  }

  const handheld = isHandheld()
  return (
    <div className="measure-photos">
      {photos.length + waiting.length > 0 && (
        <ul className="measure-photos__tiles">
          {photos.map(({ photoId, lines }) => (
            <li key={photoId}>
              <button type="button" className="measure-photo" aria-label={`${space}照片，${lines.length} 條尺寸`} onClick={() => measure.open(photoId)}>
                <DimensionedImage photoId={photoId} src={thumbUrl(photoUrl(photoId))} alt="" loading="lazy" />
              </button>
            </li>
          ))}
          {waiting.map((photo) => (
            <li key={photo.draftId}>
              <WaitingTile photo={photo} onOpen={() => void measure.openWaiting(photo)} />
            </li>
          ))}
        </ul>
      )}
      <div className="measure-photos__add">
        {handheld && (
          <label className="button button--secondary">
            拍照標尺寸
            <input className="visually-hidden" type="file" accept="image/*" capture="environment" onChange={pick} />
          </label>
        )}
        <label className={handheld ? 'button button--quiet' : 'button button--secondary'}>
          {handheld ? '從相簿選' : '選照片標尺寸'}
          <input className="visually-hidden" type="file" accept="image/*" onChange={pick} />
        </label>
      </div>
    </div>
  )
}

export default PhotoStrip
