import { type CSSProperties, useState } from 'react'
import type { MarkSpot } from '../../lib/photoMark.ts'
import '../../styles/marked-photo.css'
import PresentPhoto from './PresentPhoto.tsx'

function MarkedStagePhoto({ url, src, label, mark }: { url: string; src: string; label: string; mark: MarkSpot }) {
  const [ratio, setRatio] = useState(0)
  return (
    <>
      <PresentPhoto url={url} src={src} label={label} onRatio={setRatio} />
      {ratio > 0 && (
        <span className="stage-mark" aria-hidden="true">
          <span className="stage-mark__photo" style={{ '--ratio': ratio } as CSSProperties}>
            <span className="photo-ring" style={{ left: `${mark.x * 100}%`, top: `${mark.y * 100}%` }} />
          </span>
        </span>
      )}
    </>
  )
}

export default MarkedStagePhoto
