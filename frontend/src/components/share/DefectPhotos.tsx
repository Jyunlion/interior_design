import { Suspense } from 'react'
import type { SharePunchItem } from '../../api/types.ts'
import { lazyPage } from '../../lib/lazyPage.ts'
import { mainPhotoOf, markOn } from '../../lib/photoMark.ts'
import { screenUrl } from '../../lib/photoSizes.ts'
import { usePhotoViewing } from '../../lib/usePhotoViewing.ts'
import { viewerPhoto } from '../../lib/viewerPhoto.ts'
import MarkedPhoto from '../MarkedPhoto.tsx'
import PhotoLinks from '../PhotoLinks.tsx'
import { sharePhotoUrl } from '../../api/shareUrls.ts'

const PhotoViewer = lazyPage(() => import('../present/PhotoViewer.tsx'))

type Defect = Pick<SharePunchItem, 'location' | 'description' | 'photoIds' | 'mark'>

function MarkedDefect({ token, item, photoId }: { token: string; item: Defect; photoId: number }) {
  const viewing = usePhotoViewing()
  const srcFor = (id: number) => sharePhotoUrl(token, id)
  const mark = markOn(item, photoId)
  return (
    <>
      <button type="button" className="defect-photo" aria-label={`放大看：${item.description}`} onClick={() => viewing.open(photoId)}>
        <MarkedPhoto photoId={photoId} src={screenUrl(srcFor(photoId))} alt="圈出位置的缺失照片" mark={mark} />
      </button>
      {viewing.viewed === photoId && (
        <Suspense fallback={null}>
          <PhotoViewer photos={[{ ...viewerPhoto(photoId, item.description, item.location, item.description), mark }]} start={0} photoSrc={srcFor} onClose={viewing.close} />
        </Suspense>
      )}
    </>
  )
}

function DefectPhotos({ token, item }: { token: string; item: Defect }) {
  const marked = item.mark && mainPhotoOf(item)
  return (
    <>
      {marked && <MarkedDefect token={token} item={item} photoId={marked} />}
      <PhotoLinks ids={item.photoIds.filter((id) => id !== marked)} srcFor={(id) => sharePhotoUrl(token, id)} alt="缺失照片" />
    </>
  )
}

export default DefectPhotos
