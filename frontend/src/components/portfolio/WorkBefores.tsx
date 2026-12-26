import type { SharedPortfolioWork } from '../../api/types.ts'
import { earlierPhotos } from '../../lib/portfolio.ts'
import { usePhotoViewing } from '../../lib/usePhotoViewing.ts'
import PhotoViewer from '../present/PhotoViewer.tsx'
import { thumbUrl } from '../../api/fileUrls.ts'

type Props = { work: SharedPortfolioWork; photoSrc: (id: number) => string }

function WorkBefores({ work, photoSrc }: Props) {
  const photos = earlierPhotos(work)
  const viewing = usePhotoViewing()
  const start = photos.findIndex(({ item }) => item.id === viewing.viewed)
  if (photos.length === 0) {
    return null
  }
  return (
    <section className="work-befores" aria-label="施工前">
      <h3>施工前</h3>
      <ul>
        {photos.map(({ item, label, title }) => (
          <li key={item.id}>
            <button type="button" aria-label={`看大圖：${label}`} onClick={() => viewing.open(item.id)}>
              <img src={thumbUrl(photoSrc(item.photoId))} alt="" loading="lazy" />
              <span>{title}</span>
            </button>
          </li>
        ))}
      </ul>
      {start >= 0 && <PhotoViewer photos={photos} start={start} photoSrc={photoSrc} onClose={viewing.close} />}
    </section>
  )
}

export default WorkBefores
