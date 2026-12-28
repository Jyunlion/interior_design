import { useState } from 'react'
import type { CrewWorkPhoto } from '../../api/types.ts'
import { useBackLayer } from '../../lib/backLayer.ts'
import { pastDay } from '../../lib/crews.ts'
import { viewerPhoto } from '../../lib/viewerPhoto.ts'
import PhotoViewer from '../present/PhotoViewer.tsx'
import { photoUrl, thumbUrl } from '../../api/fileUrls.ts'

function CrewPhotos({ photos, today }: { photos: CrewWorkPhoto[]; today: string }) {
  const viewing = useBackLayer()
  const [start, setStart] = useState(0)
  if (photos.length === 0) {
    return null
  }
  const named = photos.map(({ photoId, caseName, trade, takenOn }, index) => viewerPhoto(photoId, `${caseName} ${trade} 第 ${index + 1} 張`, caseName, trade, pastDay(takenOn, today)))

  return (
    <section className="crew-part" aria-label="師傅的施工照片">
      <h3 className="section-title">
        做過的工 <span className="muted">最近 {photos.length} 張</span>
      </h3>
      <ul className="crew-album">
        {named.map(({ item, label, place }, index) => (
          <li key={item.photoId}>
            <button
              type="button"
              aria-label={`看大圖：${label}`}
              onClick={() => {
                setStart(index)
                viewing.show()
              }}
            >
              <img src={thumbUrl(photoUrl(item.photoId))} alt="" loading="lazy" />
              <span>{place}</span>
            </button>
          </li>
        ))}
      </ul>
      {viewing.open && <PhotoViewer photos={named} start={Math.min(start, named.length - 1)} photoSrc={photoUrl} onClose={viewing.close} />}
    </section>
  )
}

export default CrewPhotos
