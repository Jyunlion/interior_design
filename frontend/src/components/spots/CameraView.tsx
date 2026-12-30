import { type ChangeEvent, type CSSProperties, type HTMLAttributes, type KeyboardEvent, type PointerEvent, type ReactNode, useEffect, useRef, useState } from 'react'
import { centreCrop } from '../../lib/photoSpots.ts'
import { screenUrl } from '../../lib/photoSizes.ts'
import { type Camera, captureFrame, isHandheld } from '../../lib/useCamera.ts'
import { useWakeLock } from '../../lib/useWakeLock.ts'
import CameraBar from './CameraBar.tsx'
import CameraIcon from './CameraIcon.tsx'
import { thumbUrl } from '../../api/fileUrls.ts'

export type Reference = { url: string; label: string; day: string }

type Aside = { shape: 'clear' | 'next'; label: string; pressed?: boolean; onPress: () => void }

type Props = {
  camera: Camera
  title: string
  place?: string
  references: Reference[]
  ratio: number | null
  onShot: (file: File) => Promise<void>
  onSkip?: () => void
  skipLabel?: string
  blank?: string
  strip?: ReactNode
  aside?: Aside
  swipe?: HTMLAttributes<HTMLDivElement>
  onClose: () => void
}

type Size = { width: number; height: number }

const holdKeys = [' ', 'Enter']

function CameraView({ camera: { phase, stream, supported, restart }, title, place, references, ratio, onShot, onSkip, skipLabel, blank = '選這個角度的第一張照片', strip, aside, swipe, onClose }: Props) {
  const video = useRef<HTMLVideoElement>(null)
  const [size, setSize] = useState<Size | null>(null)
  const [chosen, setChosen] = useState(0)
  const [ghost, setGhost] = useState(45)
  const [holding, setHolding] = useState(false)
  const [taking, setTaking] = useState(false)
  const reference = references[Math.min(chosen, references.length - 1)]
  const live = phase !== 'off'
  const landscape = size !== null && size.width > size.height
  const shown = ratio ?? (landscape ? 4 / 3 : 3 / 4)
  const turned = live && ratio !== null && size !== null && ratio !== 1 && landscape !== ratio > 1
  useWakeLock()

  useEffect(() => {
    const element = video.current
    if (!element) {
      return
    }
    element.srcObject = stream
    const measure = () => element.videoWidth > 0 && setSize({ width: element.videoWidth, height: element.videoHeight })
    element.addEventListener('loadedmetadata', measure)
    element.addEventListener('resize', measure)
    return () => {
      element.removeEventListener('loadedmetadata', measure)
      element.removeEventListener('resize', measure)
      element.srcObject = null
    }
  }, [stream])

  async function shoot() {
    if (!video.current || !size || taking) {
      return
    }
    setTaking(true)
    const file = await captureFrame(video.current, centreCrop(size.width, size.height, shown))
    if (file) {
      await onShot(file)
    }
    setTaking(false)
  }

  async function pick(event: ChangeEvent<HTMLInputElement>) {
    const [file] = event.target.files ?? []
    event.target.value = ''
    if (file) {
      setTaking(true)
      await onShot(file)
      setTaking(false)
    }
  }

  const hold = {
    onPointerDown: (event: PointerEvent) => event.isPrimary && setHolding(true),
    onPointerUp: () => setHolding(false),
    onPointerCancel: () => setHolding(false),
    onPointerLeave: () => setHolding(false),
    onContextMenu: (event: { preventDefault: () => void }) => event.preventDefault(),
  }
  const holdByKey = {
    onKeyDown: (event: KeyboardEvent) => holdKeys.includes(event.key) && setHolding(true),
    onKeyUp: () => setHolding(false),
    onBlur: () => setHolding(false),
  }
  const handheld = isHandheld()
  const retry = !live && supported && (
    <button type="button" className="spot-camera__retry" onClick={restart}>
      再開一次相機
    </button>
  )
  const opacity = !live || holding ? 1 : ghost / 100

  return (
    <main className="spot-camera">
      <CameraBar title={title} place={place} onClose={onClose} onSkip={onSkip} skipLabel={skipLabel} />
      <div className={`spot-camera__stage${swipe ? ' spot-camera__stage--swipe' : ''}`} {...swipe}>
        {live || reference ? (
          <div className="spot-camera__frame" style={{ '--ratio': shown } as CSSProperties} {...(live && reference ? hold : {})}>
            {live && <video ref={video} aria-label="相機畫面" autoPlay playsInline muted />}
            {reference && <img src={screenUrl(reference.url)} alt={`${title}${reference.label}`} draggable={false} style={{ opacity, backgroundImage: `url("${thumbUrl(reference.url)}")` }} />}
            {live && <span className="spot-camera__grid" aria-hidden="true" />}
            {reference && (!live || holding) && (
              <span className="spot-camera__tag">
                {reference.label}　{reference.day}
              </span>
            )}
            {phase === 'starting' && !taking && <p className="spot-camera__hint">開相機中…</p>}
            {turned && <p className="spot-camera__hint">{ratio > 1 ? '手機轉橫拍' : '手機轉直拍'}</p>}
            {retry}
          </div>
        ) : (
          <div className="spot-camera__blank">
            <CameraIcon shape={supported ? 'off' : 'photos'} />
            <p>{supported ? '相機沒有打開' : blank}</p>
            {retry}
          </div>
        )}
        {taking && (
          <p className="spot-camera__hint" role="status">
            處理照片中…
          </p>
        )}
      </div>
      <div className="spot-camera__controls">
        {strip}
        {references.length > 1 && (
          <div className="spot-camera__references" role="group" aria-label="疊哪一張">
            {references.map(({ url, label }, index) => (
              <button key={url} type="button" aria-pressed={index === chosen} onClick={() => setChosen(index)}>
                {label}
              </button>
            ))}
          </div>
        )}
        {live && reference && (
          <label className="spot-camera__ghost">
            <span>淡</span>
            <input type="range" min="0" max="100" step="5" value={ghost} aria-label="疊圖深淺" aria-valuetext={`${ghost}%`} onChange={(event) => setGhost(Number(event.target.value))} />
            <span>濃</span>
          </label>
        )}
        <div className="spot-camera__shoot">
          {live || handheld ? (
            <label className="spot-camera__side">
              <CameraIcon shape="photos" />
              選照片
              <input className="visually-hidden" type="file" accept="image/*" onChange={(event) => void pick(event)} />
            </label>
          ) : (
            <span />
          )}
          {live ? (
            <button type="button" className="spot-camera__shutter" aria-label="拍照" disabled={size === null || phase !== 'live' || taking} onClick={() => void shoot()} />
          ) : handheld ? (
            <label className="spot-camera__shutter">
              <CameraIcon shape="camera" />
              <span className="visually-hidden">用手機相機拍</span>
              <input className="visually-hidden" type="file" accept="image/*" capture="environment" onChange={(event) => void pick(event)} />
            </label>
          ) : (
            <label className="spot-camera__choose">
              <CameraIcon shape="photos" />
              選照片
              <input className="visually-hidden" type="file" accept="image/*" onChange={(event) => void pick(event)} />
            </label>
          )}
          {live && reference ? (
            <button type="button" className="spot-camera__side" aria-pressed={holding} {...hold} {...holdByKey}>
              <CameraIcon shape="compare" />
              按住對照
            </button>
          ) : (
            aside && (
              <button type="button" className="spot-camera__side" aria-pressed={aside.pressed} onClick={aside.onPress}>
                <CameraIcon shape={aside.shape} />
                {aside.label}
              </button>
            )
          )}
        </div>
      </div>
    </main>
  )
}

export default CameraView
