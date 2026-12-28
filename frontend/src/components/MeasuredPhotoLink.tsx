import { Suspense, useId } from 'react'
import { lazyPage } from '../lib/lazyPage.ts'
import type { MarkSpot } from '../lib/photoMark.ts'
import { usePhotoViewing } from '../lib/usePhotoViewing.ts'
import { viewerPhoto } from '../lib/viewerPhoto.ts'
import MarkedPhoto from './MarkedPhoto.tsx'

const PhotoViewer = lazyPage(() => import('./present/PhotoViewer.tsx'))

type Props = { photoId: number; srcFor: (id: number) => string; src: string; alt: string; mark?: MarkSpot; frame?: number }

function MeasuredPhotoLink({ photoId, srcFor, src, alt, mark, frame }: Props) {
  const viewing = usePhotoViewing(useId())
  return (
    <>
      <button type="button" className="defect-photo" onClick={() => viewing.open(photoId)}>
        <MarkedPhoto photoId={photoId} src={src} alt={alt} mark={mark} frame={frame} />
      </button>
      {viewing.viewed === photoId && (
        <Suspense fallback={null}>
          <PhotoViewer photos={[{ ...viewerPhoto(photoId, alt, alt), mark }]} start={0} photoSrc={srcFor} onClose={viewing.close} />
        </Suspense>
      )}
    </>
  )
}

export default MeasuredPhotoLink
