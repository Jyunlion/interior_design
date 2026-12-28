import { useState } from 'react'
import { intakePhotoUrl } from '../../api/intakes.ts'
import type { ClientIntake } from '../../api/types.ts'
import { screenUrl } from '../../lib/photoSizes.ts'
import { useBackLayer } from '../../lib/backLayer.ts'
import { viewerPhoto } from '../../lib/viewerPhoto.ts'
import PhotoViewer from '../present/PhotoViewer.tsx'

function ProspectPhotos({ intake }: { intake: ClientIntake }) {
  const viewing = useBackLayer()
  const [start, setStart] = useState(0)
  const kinds = [
    { title: '現況照片', ids: intake.photoIds },
    { title: '參考照片', ids: intake.referencePhotoIds },
  ].filter(({ ids }) => ids.length > 0)
  const photos = kinds.flatMap(({ title, ids }) => ids.map((id, index) => viewerPhoto(id, `${title} ${index + 1}`, title)))
  if (photos.length === 0) {
    return null
  }

  function open(photoId: number) {
    setStart(photos.findIndex(({ item }) => item.photoId === photoId))
    viewing.show()
  }

  return (
    <>
      {kinds.map(({ title, ids }) => (
        <section key={title} className="prospect-photos" aria-label={title}>
          <h3 className="section-title">
            {title} <span className="muted">{ids.length} 張</span>
          </h3>
          <ul className={`prospect-photos__strip${ids.length === 1 ? ' prospect-photos__strip--one' : ''}`}>
            {ids.map((id, index) => (
              <li key={id}>
                <button type="button" onClick={() => open(id)}>
                  <img src={screenUrl(intakePhotoUrl(id))} alt={`${title} ${index + 1}`} loading="lazy" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {viewing.open && <PhotoViewer photos={photos} start={start} photoSrc={intakePhotoUrl} onClose={viewing.close} />}
    </>
  )
}

export default ProspectPhotos
