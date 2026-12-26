import { Link } from 'react-router'
import type { BorrowedSample } from '../../api/types.ts'
import { borrowedPagePath, borrowedPath } from '../../lib/borrowedPath.ts'
import { sampleLabel } from '../../lib/borrowedSamples.ts'
import SamplePhoto from './SamplePhoto.tsx'
import '../../styles/borrowed-samples.css'

function AgendaSamples({ samples, caseId }: { samples: BorrowedSample[]; caseId: number }) {
  if (samples.length === 0) {
    return null
  }
  return (
    <section className="agenda-samples" aria-label="要帶的樣品">
      <div className="agenda-samples__head">
        <h2>要帶的樣品 {samples.length} 件</h2>
        <Link className="button button--quiet button--small" to={borrowedPagePath('new', caseId)}>
          ＋ 再借
        </Link>
      </div>
      <ul className="agenda-samples__strip">
        {samples.map((sample) => (
          <li key={sample.id}>
            <Link to={borrowedPath}>
              <SamplePhoto photoId={sample.photoId} title={sampleLabel(sample)} />
              <span className="agenda-samples__name">{sampleLabel(sample)}</span>
              <span className="muted">{sample.vendor}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

export default AgendaSamples
