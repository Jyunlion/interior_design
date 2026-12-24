import type { CSSProperties, MouseEvent } from 'react'
import { type MarkSpot, spotAt } from '../../lib/photoMark.ts'
import { usePhotoRatio } from '../../lib/usePhotoRatio.ts'

type Props = { url: string; mark?: MarkSpot; onMark: (mark: MarkSpot) => void }

const middle: MarkSpot = { x: 0.5, y: 0.5 }

function MarkStage({ url, mark, onMark }: Props) {
  const ratio = usePhotoRatio(url || undefined)

  function place({ detail, clientX, clientY, currentTarget }: MouseEvent<HTMLButtonElement>) {
    onMark(detail === 0 ? middle : spotAt(clientX, clientY, currentTarget.getBoundingClientRect()))
  }

  return (
    <div className="spot-camera__stage">
      <button type="button" className="spot-camera__frame mark-stage" style={{ '--ratio': ratio } as CSSProperties} aria-label={mark ? '位置標好了，點別處可以改' : '點照片標出位置'} onClick={place}>
        {url && <img src={url} alt="" />}
        {mark && <span key={`${mark.x} ${mark.y}`} className="photo-ring photo-ring--placed" style={{ left: `${mark.x * 100}%`, top: `${mark.y * 100}%` }} />}
      </button>
      {!mark && <p className="spot-camera__hint mark-stage__hint">點一下標出位置</p>}
    </div>
  )
}

export default MarkStage
