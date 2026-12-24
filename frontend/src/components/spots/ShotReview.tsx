import { type CSSProperties, type ReactNode, useRef } from 'react'
import { useUnsavedEdit } from '../../lib/unsavedEdits.ts'
import BeforeAfterCompare from '../BeforeAfterCompare.tsx'
import CameraBar from './CameraBar.tsx'
import type { Reference } from './CameraView.tsx'

type Props = {
  title: string
  place?: string
  shot: string
  reference?: Reference
  ratio: number
  error: string
  busy: boolean
  save: () => Promise<boolean>
  onKept: () => void
  onRetake: () => void
  onClose: () => void
  keepLabel: string
  canKeep?: boolean
  children?: ReactNode
}

function ShotReview({ title, place, shot, reference, ratio, error, busy, save, onKept, onRetake, onClose, keepLabel, canKeep = true, children }: Props) {
  const element = useRef<HTMLElement>(null)
  const keep = useUnsavedEdit({ dirty: !busy, what: '剛拍的照片', save, element, notSent: true })

  async function keepShot() {
    if (await keep()) {
      onKept()
    }
  }

  return (
    <main ref={element} className={`spot-camera${children ? ' spot-camera--naming' : ''}`}>
      <CameraBar title={title} place={place} onClose={onClose} />
      <div className="spot-camera__stage">
        <div className="spot-camera__frame" style={{ '--ratio': ratio } as CSSProperties}>
          {shot && (reference ? <BeforeAfterCompare before={reference.url} after={shot} space={title} tags={[`${reference.label} ${reference.day}`, '剛拍的']} /> : <img src={shot} alt="剛拍的照片" />)}
        </div>
      </div>
      <div className="spot-camera__controls">
        {children}
        {error && (
          <p className="spot-camera__error" role="alert">
            {error}
          </p>
        )}
        <div className="spot-camera__decide">
          <button type="button" className="button button--secondary" disabled={busy} onClick={onRetake}>
            重拍
          </button>
          <button type="button" className="button button--primary" disabled={busy || !canKeep} aria-busy={busy} onClick={() => void keepShot()}>
            {busy ? '儲存中…' : keepLabel}
          </button>
        </div>
      </div>
    </main>
  )
}

export default ShotReview
