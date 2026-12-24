import { useState, type ReactNode } from 'react'
import { photoUrl, thumbUrl } from '../api/client.ts'
import '../styles/case-cover.css'

type Props = { photoId?: number; size: number; lazy?: boolean; children: ReactNode }

function CaseCover({ photoId = 0, size, lazy = false, children }: Props) {
  const [broken, setBroken] = useState(0)
  return (
    <span className="case-cover" style={{ width: size, height: size }}>
      {photoId > 0 && broken !== photoId ? (
        <img src={thumbUrl(photoUrl(photoId))} alt="" width={size} height={size} loading={lazy ? 'lazy' : 'eager'} decoding="async" onError={() => setBroken(photoId)} />
      ) : (
        children
      )}
    </span>
  )
}

export default CaseCover
