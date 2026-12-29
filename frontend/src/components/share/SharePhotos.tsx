import { Suspense, useId } from 'react'
import { thumbUrl } from '../../api/fileUrls.ts'
import { sharePhotoUrl } from '../../api/shareUrls.ts'
import { lazyPage } from '../../lib/lazyPage.ts'
import { usePhotoViewing } from '../../lib/usePhotoViewing.ts'
import { viewerPhoto } from '../../lib/viewerPhoto.ts'
import MarkedPhoto from '../MarkedPhoto.tsx'

const PhotoViewer = lazyPage(() => import('../present/PhotoViewer.tsx'))

type Props = { token: string; ids: number[]; title: string; spec?: string }

function SharePhotos({ token, ids, title, spec }: Props) {
  const viewing = usePhotoViewing(useId())
  const srcFor = (id: number) => sharePhotoUrl(token, id)
  const viewed = ids.indexOf(viewing.viewed)
  const alt = `${title} 樣品照片`
  if (ids.length === 0) {
    return null
  }
  return (
    <div className="photo-grid">
      {ids.map((id, index) => (
        <button key={id} type="button" className="defect-photo" aria-label={`放大：${alt}${ids.length > 1 ? ` ${index + 1}` : ''}`} onClick={() => viewing.open(id)}>
          <MarkedPhoto photoId={id} src={thumbUrl(srcFor(id))} alt={alt} frame={1} />
        </button>
      ))}
      {viewed >= 0 && (
        <Suspense fallback={null}>
          <PhotoViewer photos={ids.map((id) => viewerPhoto(id, alt, title, '', spec))} start={viewed} photoSrc={srcFor} onClose={viewing.close} />
        </Suspense>
      )}
    </div>
  )
}

export default SharePhotos
