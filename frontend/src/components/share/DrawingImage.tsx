import { type ReactNode, Suspense, useId } from 'react'
import { lazyPage } from '../../lib/lazyPage.ts'
import { usePhotoViewing } from '../../lib/usePhotoViewing.ts'
import { viewerPhoto } from '../../lib/viewerPhoto.ts'

const PhotoViewer = lazyPage(() => import('../present/PhotoViewer.tsx'))

type Props = { documentId: number; url: string; title: string; className: string; children: ReactNode }

function DrawingImage({ documentId, url, title, className, children }: Props) {
  const viewing = usePhotoViewing(useId())
  const notAPhoto = -documentId
  return (
    <>
      <button type="button" className={`drawing-image ${className}`} onClick={() => viewing.open(notAPhoto)}>
        {children}
      </button>
      {viewing.viewed === notAPhoto && (
        <Suspense fallback={null}>
          <PhotoViewer photos={[viewerPhoto(notAPhoto, title, title)]} start={0} photoSrc={() => url} onClose={viewing.close} />
        </Suspense>
      )}
    </>
  )
}

export default DrawingImage
