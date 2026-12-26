import { borrowedPhotoUrl } from '../../api/borrowed.ts'
import { thumbUrl } from '../../api/fileUrls.ts'

function SamplePhoto({ photoId, title }: { photoId: number; title: string }) {
  return photoId ? (
    <span className="sample-photo">
      <img src={thumbUrl(borrowedPhotoUrl(photoId))} alt="" loading="lazy" decoding="async" />
    </span>
  ) : (
    <span className="sample-photo sample-photo--card" aria-hidden="true">
      {title}
    </span>
  )
}

export default SamplePhoto
