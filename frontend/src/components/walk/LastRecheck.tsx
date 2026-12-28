import type { PunchItem } from '../../api/types.ts'
import { formatNearDate } from '../../lib/format.ts'
import { markOn } from '../../lib/photoMark.ts'
import { usePhotoViewing } from '../../lib/usePhotoViewing.ts'
import MarkedPhoto from '../MarkedPhoto.tsx'
import { photoUrl, thumbUrl } from '../../api/fileUrls.ts'

function LastRecheck({ item }: { item: PunchItem }) {
  const viewing = usePhotoViewing()
  const { recheck } = item
  if (!recheck) {
    return null
  }
  const photoId = recheck.photoId
  return (
    <div className="last-recheck">
      {photoId && (
        <button type="button" aria-label="看大圖：上次沒過" onClick={() => viewing.open(photoId)}>
          <MarkedPhoto photoId={photoId} src={thumbUrl(photoUrl(photoId))} alt={`${item.location} 上次沒過`} mark={markOn(item, photoId)} frame={1} lazy={false} />
        </button>
      )}
      <p>
        <span>{formatNearDate(recheck.at)} 複驗沒過</span>
        {recheck.note && <strong>{recheck.note}</strong>}
      </p>
    </div>
  )
}

export default LastRecheck
