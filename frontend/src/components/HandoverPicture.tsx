import type { HandoverItem } from '../api/types.ts'
import { handoverDrawing, handoverShape } from '../lib/handoverPictures.ts'
import PhotoLinks from './PhotoLinks.tsx'
import '../styles/handover-picture.css'

export function HandoverIcon({ name, small = false }: { name: string; small?: boolean }) {
  const shape = handoverShape(name)
  return (
    <span className={`handover-picture${small ? ' handover-picture--small' : ''}`} data-shape={shape} aria-hidden="true">
      <svg viewBox="0 0 24 24">
        <path d={handoverDrawing(shape)} />
      </svg>
    </span>
  )
}

export function HandoverPhoto({ item, srcFor }: { item: Pick<HandoverItem, 'name' | 'photoId'>; srcFor: (id: number) => string }) {
  return item.photoId ? <PhotoLinks className="handover-photo" ids={[item.photoId]} srcFor={srcFor} alt={`${item.name} 照片`} /> : null
}
