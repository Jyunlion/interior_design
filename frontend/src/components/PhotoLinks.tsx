import { thumbUrl } from '../api/client.ts'

type Props = { ids: number[]; srcFor: (id: number) => string; alt: string | ((index: number) => string); className?: string }

function PhotoLinks({ ids, srcFor, alt, className }: Props) {
  if (ids.length === 0) {
    return null
  }
  return (
    <div className={className ? `photo-grid ${className}` : 'photo-grid'}>
      {ids.map((id, index) => (
        <a key={id} href={srcFor(id)} target="_blank" rel="noreferrer">
          <img src={thumbUrl(srcFor(id))} alt={typeof alt === 'string' ? alt : alt(index)} loading="lazy" />
        </a>
      ))}
    </div>
  )
}

export default PhotoLinks
