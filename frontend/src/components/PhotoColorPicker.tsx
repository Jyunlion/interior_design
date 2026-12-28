import { type PointerEvent, useMemo, useRef, useState } from 'react'
import type { ProposalColor } from '../api/types.ts'
import { suggestedColorName } from '../lib/colorNames.ts'
import { colorAt, dominantColors, type Pixels } from '../lib/dominantColors.ts'
import { screenUrl } from '../lib/photoSizes.ts'
import { useGuardedClose, useKeepTyping } from '../lib/unsavedEdits.ts'
import { useDialogKeys } from '../lib/useDialogKeys.ts'
import ErrorText from './ErrorText.tsx'
import '../styles/photo-colors.css'
import { photoUrl, thumbUrl } from '../api/fileUrls.ts'

type Point = { across: number; down: number }

type Pick = ProposalColor & { key: number; at?: Point; photoId: number }

type Props = {
  photos: number[]
  colors: ProposalColor[]
  room: number
  onAdd: (colors: ProposalColor[]) => void
  onClose: () => void
}

const canvasEdge = 720

function drawPhoto(canvas: HTMLCanvasElement, photo: HTMLImageElement): Pixels | null {
  const scale = Math.min(1, canvasEdge / Math.max(photo.naturalWidth, photo.naturalHeight))
  canvas.width = Math.max(1, Math.round(photo.naturalWidth * scale))
  canvas.height = Math.max(1, Math.round(photo.naturalHeight * scale))
  const pen = canvas.getContext('2d', { willReadFrequently: true })
  if (!pen) {
    return null
  }
  pen.drawImage(photo, 0, 0, canvas.width, canvas.height)
  return pen.getImageData(0, 0, canvas.width, canvas.height)
}

function PhotoColorPicker({ photos, colors, room, onAdd, onClose }: Props) {
  const [photoId, setPhotoId] = useState(photos[0])
  const [pixels, setPixels] = useState<Pixels | null>(null)
  const main = useMemo(() => (pixels ? dominantColors(pixels) : []), [pixels])
  const [picks, setPicks] = useState<Pick[]>([])
  const [error, setError] = useState('')
  const canvas = useRef<HTMLCanvasElement>(null)
  const nextKey = useRef(1)
  const dragged = useRef(0)
  const full = picks.length >= room

  function addPicks() {
    onAdd(picks.map(({ name, hex }) => ({ name: name.trim(), hex })))
    onClose()
  }

  const { form } = useKeepTyping<HTMLDivElement>({
    value: picks.map(({ name, hex }) => ({ name, hex })),
    what: `吸出來的 ${picks.length} 個顏色`,
    save: async () => {
      addPicks()
      return true
    },
  })
  const close = useGuardedClose(form, onClose)
  const closeButton = useDialogKeys<HTMLButtonElement>({ Escape: close })

  function show(photo: number) {
    if (photo !== photoId) {
      setPhotoId(photo)
      setPixels(null)
      setError('')
    }
  }

  function nameFor(hex: string, others: Pick[]): string {
    return suggestedColorName(hex, [...colors, ...others].map(({ name }) => name))
  }

  function add(hex: string, at?: Point): number {
    if (full) {
      setError(`最多再加 ${room} 個`)
      return 0
    }
    const key = nextKey.current++
    setError('')
    setPicks((current) => [...current, { key, hex, name: nameFor(hex, current), at, photoId }])
    return key
  }

  function remove(key: number) {
    setError('')
    setPicks((current) => current.filter((pick) => pick.key !== key))
  }

  function touched(event: PointerEvent<HTMLCanvasElement>): { hex: string; at: Point } | null {
    const box = event.currentTarget.getBoundingClientRect()
    if (!pixels || box.width === 0 || box.height === 0) {
      return null
    }
    const inside = (value: number) => Math.min(1, Math.max(0, value))
    const at = { across: inside((event.clientX - box.left) / box.width), down: inside((event.clientY - box.top) / box.height) }
    return { hex: colorAt(pixels, at.across, at.down), at }
  }

  function press(event: PointerEvent<HTMLCanvasElement>) {
    const touch = event.isPrimary && event.button === 0 ? touched(event) : null
    if (touch) {
      event.currentTarget.setPointerCapture?.(event.pointerId)
      dragged.current = add(touch.hex, touch.at)
    }
  }

  function drag(event: PointerEvent<HTMLCanvasElement>) {
    const key = dragged.current
    const touch = key ? touched(event) : null
    if (touch) {
      setPicks((current) => {
        const others = current.filter((pick) => pick.key !== key)
        return current.map((pick) => (pick.key === key ? { ...pick, ...touch, name: nameFor(touch.hex, others) } : pick))
      })
    }
  }

  return (
    <>
      <button type="button" className="sheet-backdrop" aria-label="關閉吸色" onClick={close} />
      <div ref={form} className="sheet photo-colors" role="dialog" aria-modal="true" aria-label="從照片吸色">
        <div className="sheet__header sheet__header--title">
          <h2 className="sheet__title">從照片吸色</h2>
          <button ref={closeButton} type="button" className="button button--secondary" onClick={close}>
            關閉
          </button>
        </div>
        {photos.length > 1 && (
          <div className="photo-colors__photos" role="group" aria-label="用哪一張照片">
            {photos.map((id, index) => (
              <button key={id} type="button" aria-label={`照片 ${index + 1}`} aria-pressed={id === photoId} onClick={() => show(id)}>
                <img src={thumbUrl(photoUrl(id))} alt="" loading="lazy" />
              </button>
            ))}
          </div>
        )}
        <div className="photo-colors__stage">
          <div className="photo-colors__photo">
            <canvas
              ref={canvas}
              role="img"
              aria-label="點照片上的一點吸色"
              onPointerDown={press}
              onPointerMove={drag}
              onPointerUp={() => (dragged.current = 0)}
              onPointerCancel={() => (dragged.current = 0)}
            />
            {picks.map(({ key, hex, at, photoId: from }) => at && from === photoId && <span key={key} className="photo-colors__spot" style={{ left: `${at.across * 100}%`, top: `${at.down * 100}%`, backgroundColor: hex }} />)}
          </div>
          <img
            key={photoId}
            hidden
            src={screenUrl(photoUrl(photoId))}
            alt=""
            onLoad={(event) => setPixels(canvas.current && drawPhoto(canvas.current, event.currentTarget))}
            onError={() => setError('照片沒讀到，換一張或關掉再試')}
          />
        </div>
        {main.length > 0 && (
          <div className="photo-colors__main" role="group" aria-label="照片裡的主要顏色">
            {main.map((hex) => {
              const picked = picks.find((pick) => pick.hex === hex && !pick.at)
              return (
                <button key={hex} type="button" aria-label={`${suggestedColorName(hex)} ${hex}`} aria-pressed={Boolean(picked)} style={{ backgroundColor: hex }} onClick={() => (picked ? remove(picked.key) : add(hex))}>
                  {picked && <span aria-hidden="true">✓</span>}
                </button>
              )
            })}
          </div>
        )}
        {picks.length > 0 && (
          <ul className="photo-colors__picks" aria-label="要加入的顏色">
            {picks.map(({ key, hex, name }) => (
              <li key={key}>
                <span className="swatch__color" style={{ backgroundColor: hex }} />
                <input
                  className="input"
                  aria-label={`${hex} 的色名`}
                  placeholder={hex}
                  maxLength={60}
                  value={name}
                  onChange={(event) => setPicks((current) => current.map((pick) => (pick.key === key ? { ...pick, name: event.target.value } : pick)))}
                />
                <button type="button" className="photo-colors__drop" aria-label={`不要 ${name || hex}`} onClick={() => remove(key)}>
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="photo-colors__bar">
          <ErrorText message={error} />
          <button
            type="button"
            className="button button--primary button--block"
            disabled={picks.length === 0}
            onClick={addPicks}
          >
            {picks.length > 0 ? `加入 ${picks.length} 色` : '點照片來吸色'}
          </button>
        </div>
      </div>
    </>
  )
}

export default PhotoColorPicker
