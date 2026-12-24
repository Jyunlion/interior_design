import type { CrewRework } from '../api/types.ts'
import { formatShortDateTime } from '../lib/format.ts'
import PhotoLinks from './PhotoLinks.tsx'

type Props = { label: string; rework: CrewRework; photoSrc: (id: number) => string }

function ReworkRequestFold({ label, rework, photoSrc }: Props) {
  return (
    <details className="rework-request">
      <summary>
        <span className="rework-request__line">
          {label}：{rework.note}
        </span>
        {rework.photoIds.length > 0 && <span className="muted rework-request__count">・{rework.photoIds.length} 張照片</span>}
      </summary>
      <div className="stack">
        <p className="muted">{formatShortDateTime(rework.requestedAt)} 提出</p>
        <p className="pre-wrap">{rework.note}</p>
        <PhotoLinks ids={rework.photoIds} srcFor={photoSrc} alt="當時要補做的地方" className="photo-grid--whole" />
      </div>
    </details>
  )
}

export default ReworkRequestFold
