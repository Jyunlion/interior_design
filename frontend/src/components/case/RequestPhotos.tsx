import { usePhotoViewing } from '../../lib/usePhotoViewing.ts'
import { viewerPhoto } from '../../lib/viewerPhoto.ts'
import PhotoViewer from '../present/PhotoViewer.tsx'
import { photoUrl, thumbUrl } from '../../api/fileUrls.ts'

function RequestPhotos({ ids, place }: { ids: number[]; place: string }) {
  const viewing = usePhotoViewing()
  const start = ids.indexOf(viewing.viewed)
  return (
    <>
      <div className="photo-grid request-photos">
        {ids.map((id, index) => (
          <button key={id} type="button" aria-label={`看大圖：業主附的第 ${index + 1} 張照片`} onClick={() => viewing.open(id)}>
            <img src={thumbUrl(photoUrl(id))} alt="業主附的照片" loading="lazy" />
          </button>
        ))}
      </div>
      {start >= 0 && <PhotoViewer photos={ids.map((id) => viewerPhoto(id, '', place))} start={start} photoSrc={photoUrl} onClose={viewing.close} />}
    </>
  )
}

export default RequestPhotos
