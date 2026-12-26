import { useContext } from 'react'
import { DimensionsContext } from '../lib/dimensionContext.ts'
import MeasuredPhotoLink from './MeasuredPhotoLink.tsx'
import { thumbUrl } from '../api/fileUrls.ts'

type Props = { ids: number[]; srcFor: (id: number) => string; alt: string | ((index: number) => string); className?: string }

function PhotoLinks({ ids, srcFor, alt, className }: Props) {
  const { linesOf } = useContext(DimensionsContext)
  if (ids.length === 0) {
    return null
  }
  return (
    <div className={className ? `photo-grid ${className}` : 'photo-grid'}>
      {ids.map((id, index) => {
        const text = typeof alt === 'string' ? alt : alt(index)
        const src = thumbUrl(srcFor(id))
        return linesOf(id).length > 0 ? (
          <MeasuredPhotoLink key={id} photoId={id} srcFor={srcFor} src={src} alt={text} frame={1} />
        ) : (
          <a key={id} href={srcFor(id)} target="_blank" rel="noreferrer">
            <img src={src} alt={text} loading="lazy" />
          </a>
        )
      })}
    </div>
  )
}

export default PhotoLinks
