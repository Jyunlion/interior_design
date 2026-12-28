import type { QuoteSample } from '../../api/types.ts'
import { screenUrl } from '../../lib/photoSizes.ts'
import { sampleLabel, sampleNote } from '../../lib/quoteBook.ts'
import { sharePhotoUrl } from '../../api/shareUrls.ts'
import { thumbUrl } from '../../api/fileUrls.ts'

type Props = { token: string; space: string; samples: QuoteSample[]; named: boolean; onOpen: (photoId: number) => void }

function SpaceSamples({ token, space, samples, named, onOpen }: Props) {
  if (samples.length === 0) {
    return null
  }
  return (
    <ul className="space-samples" aria-label={`${space}的照片`}>
      {samples.map((sample) => {
        const url = sharePhotoUrl(token, sample.photoId)
        const scene = sample.state === 'scheme'
        return (
          <li key={sample.photoId} className={`space-samples__${sample.state}`}>
            <button type="button" aria-label={`看大圖：${space} ${sampleLabel(sample)}`} onClick={() => onOpen(sample.photoId)}>
              <img src={scene ? screenUrl(url) : thumbUrl(url)} alt="" loading="lazy" />
            </button>
            {(named || !scene) && <span>{sampleLabel(sample)}</span>}
            {!scene && <span className="muted">{sampleNote(sample)}</span>}
          </li>
        )
      })}
    </ul>
  )
}

export default SpaceSamples
