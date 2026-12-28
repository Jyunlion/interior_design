import { Suspense } from 'react'
import type { PunchItem } from '../../api/types.ts'
import { lazyPage } from '../../lib/lazyPage.ts'
import { mainPhotoOf, markOn } from '../../lib/photoMark.ts'
import { screenUrl } from '../../lib/photoSizes.ts'
import { usePhotoViewing } from '../../lib/usePhotoViewing.ts'
import { viewerPhoto } from '../../lib/viewerPhoto.ts'
import MarkedPhoto from '../MarkedPhoto.tsx'
import '../../styles/fixed-photos.css'
import { sharePhotoUrl } from '../../api/shareUrls.ts'
import { thumbUrl } from '../../api/fileUrls.ts'

const PhotoViewer = lazyPage(() => import('../present/PhotoViewer.tsx'))

function FixedPhotos({ token, item, fixedPhotoIds }: { token: string; item: PunchItem; fixedPhotoIds: number[] }) {
  const viewing = usePhotoViewing()
  const srcFor = (id: number) => sharePhotoUrl(token, id)
  const main = mainPhotoOf(item)
  const before = main ? [main, ...item.photoIds.filter((id) => id !== main)] : []
  const sides = [
    { label: '原本', ids: before },
    { label: '改好', ids: fixedPhotoIds },
  ].filter(({ ids }) => ids.length > 0)
  const photos = sides.flatMap(({ label, ids }) => ids.map((id) => ({ ...viewerPhoto(id, `${item.description} ${label}`, item.location, label, item.description), mark: markOn(item, id) })))
  const viewed = photos.findIndex((photo) => photo.item.photoId === viewing.viewed)

  return (
    <div className="fixed-photos">
      {sides.map(({ label, ids: [first, ...more] }) => (
        <div key={label} className="fixed-photos__side">
          <button type="button" aria-label={`看大圖：${item.description} ${label}`} onClick={() => viewing.open(first)}>
            <MarkedPhoto photoId={first} src={screenUrl(srcFor(first))} alt={`${item.description} ${label}`} mark={markOn(item, first)} frame={1} />
          </button>
          <span className="fixed-photos__label">{label}</span>
          {more.length > 0 && (
            <div className="fixed-photos__more">
              {more.map((id, index) => (
                <button key={id} type="button" aria-label={`看大圖：${item.description} ${label}第 ${index + 2} 張`} onClick={() => viewing.open(id)}>
                  <MarkedPhoto photoId={id} src={thumbUrl(srcFor(id))} alt="" mark={markOn(item, id)} frame={1} />
                </button>
              ))}
            </div>
          )}
        </div>
      ))}
      {viewed >= 0 && (
        <Suspense fallback={null}>
          <PhotoViewer photos={photos} start={viewed} photoSrc={srcFor} onClose={viewing.close} />
        </Suspense>
      )}
    </div>
  )
}

export default FixedPhotos
