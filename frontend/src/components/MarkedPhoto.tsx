import { type CSSProperties, useState } from 'react'
import { coverPlace, type MarkSpot } from '../lib/photoMark.ts'
import DimensionedImage from './DimensionedImage.tsx'
import '../styles/marked-photo.css'

type Props = { photoId?: number; src: string; alt: string; mark?: MarkSpot; frame?: number; lazy?: boolean }

const percent = (share: number) => `${share * 100}%`

function MarkedPhoto({ photoId, src, alt, mark, frame, lazy = true }: Props) {
  const [ratio, setRatio] = useState(0)
  const place = frame && mark && ratio > 0 ? coverPlace(ratio, frame, mark) : null
  const ring = place ?? (!frame && mark && ratio > 0 ? { left: percent(mark.x), top: percent(mark.y) } : null)

  return (
    <span className={`marked-photo${frame ? ' marked-photo--cover' : ''}`} style={frame ? ({ '--frame': frame } as CSSProperties) : undefined}>
      <DimensionedImage photoId={photoId} src={src} alt={alt} loading={lazy ? 'lazy' : undefined} draggable={false} style={place ? { objectPosition: place.position } : undefined} onLoad={({ currentTarget: { naturalWidth, naturalHeight } }) => setRatio(naturalHeight > 0 ? naturalWidth / naturalHeight : 0)} />
      {ring && <span className="photo-ring" style={{ left: ring.left, top: ring.top }} aria-hidden="true" />}
    </span>
  )
}

export default MarkedPhoto
