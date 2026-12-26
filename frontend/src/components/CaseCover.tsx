import { useState, type CSSProperties, type ReactNode } from 'react'
import '../styles/case-cover.css'
import { photoUrl, thumbUrl } from '../api/fileUrls.ts'

type Props = { photoId?: number; size: number; lazy?: boolean; children: ReactNode }

function CaseCover({ photoId = 0, size, lazy = false, children }: Props) {
  const [broken, setBroken] = useState(0)
  return (
    <span className="case-cover" style={{ '--cover-size': `${size}px` } as CSSProperties}>
      {photoId > 0 && broken !== photoId ? (
        <img src={thumbUrl(photoUrl(photoId))} alt="" width={size} height={size} loading={lazy ? 'lazy' : 'eager'} decoding="async" onError={() => setBroken(photoId)} />
      ) : (
        children
      )}
    </span>
  )
}

export default CaseCover
