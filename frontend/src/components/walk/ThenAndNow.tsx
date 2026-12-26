import type { PunchItem } from '../../api/types.ts'
import { formatNearDate } from '../../lib/format.ts'
import { markOn, originalPhotoOf } from '../../lib/photoMark.ts'
import { screenUrl } from '../../lib/photoSizes.ts'
import { usePhotoViewing } from '../../lib/usePhotoViewing.ts'
import { useWideScreen } from '../../lib/useWideScreen.ts'
import { viewerPhoto } from '../../lib/viewerPhoto.ts'
import MarkedPhoto from '../MarkedPhoto.tsx'
import PhotoViewer from '../present/PhotoViewer.tsx'
import { photoUrl } from '../../api/fileUrls.ts'

type Side = { label: string; photoId?: number; missing: string }

function ThenAndNow({ item }: { item: PunchItem }) {
  const wide = useWideScreen()
  const viewing = usePhotoViewing()
  const { fixReport: report, location, description } = item
  const then: Side = { label: '原本', photoId: originalPhotoOf(item), missing: '當時沒拍照' }
  const now: Side = { label: report ? `改好 ${formatNearDate(report.at)}` : '改好', photoId: report?.photoIds[0], missing: '師傅沒附照片' }
  const photos = [...item.photoIds.map((id) => (id === item.recheck?.photoId ? viewerPhoto(id, `${location} 上次沒過`, location, '上次沒過', item.recheck.note) : viewerPhoto(id, `${location} 原本`, location, '原本', description))), ...(report?.photoIds ?? []).map((id) => viewerPhoto(id, `${location} 改好`, location, '改好', report?.note))]
  const viewed = photos.findIndex((photo) => photo.item.photoId === viewing.viewed)

  return (
    <div className="spot-camera__stage then-now">
      {[then, now].map(({ label, photoId, missing }) => (
        <div key={label} className="then-now__side" style={{ aspectRatio: wide ? 3 / 4 : 4 / 3 }}>
          {photoId ? (
            <button type="button" aria-label={`看大圖：${label}`} onClick={() => viewing.open(photoId)}>
              <MarkedPhoto photoId={photoId} src={screenUrl(photoUrl(photoId))} alt={`${location} ${label}`} mark={label === then.label ? markOn(item, photoId) : undefined} frame={wide ? 3 / 4 : 4 / 3} lazy={false} />
            </button>
          ) : (
            <p>{missing}</p>
          )}
          <span className="spot-camera__tag">{label}</span>
        </div>
      ))}
      {viewed >= 0 && <PhotoViewer photos={photos} start={viewed} photoSrc={photoUrl} onClose={viewing.close} />}
    </div>
  )
}

export default ThenAndNow
