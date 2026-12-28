import type { MouseEvent } from 'react'
import { type MarkSpot, spotAt } from '../../lib/photoMark.ts'
import MarkedPhoto from '../MarkedPhoto.tsx'

const middle: MarkSpot = { x: 0.5, y: 0.5 }

function MarkablePhoto({ src, mark, onMark }: { src: string; mark?: MarkSpot; onMark: (mark: MarkSpot) => void }) {
  function place({ detail, clientX, clientY, currentTarget }: MouseEvent<HTMLButtonElement>) {
    onMark(detail === 0 ? middle : spotAt(clientX, clientY, currentTarget.getBoundingClientRect()))
  }

  return (
    <button type="button" className="report-photo" aria-label={mark ? '圈好了，點別處可以改位置' : '點照片，圈出要修的地方'} onClick={place}>
      <MarkedPhoto src={src} alt="" mark={mark} lazy={false} />
    </button>
  )
}

export default MarkablePhoto
