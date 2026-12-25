import { type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode, type SyntheticEvent, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { centredOn, distance, middle, onScreen, type Point, type Size, spreadZoom, type View, zoomedAt } from '../../lib/planView.ts'
import { dotsNear, type SheetDot } from '../../lib/sheetPins.ts'
import { closeUpZoom, isDoubleTap, keptOnStage, mostZoom, placeInside, sameShape, sheetFit, type Tap, wholeSheet } from '../../lib/sheetView.ts'
import { useLatestCallback } from '../../lib/useLatestCallback.ts'
import { isWideScreen } from '../../lib/useWideScreen.ts'
import SheetDots from './SheetDots.tsx'
import '../../styles/before-after-compare.css'

export type Overlay = { src: string; label: string; at: number; onSlide?: (at: number) => void; onShape?: (same: boolean) => void }

export type StagePins = { dots: SheetDot[]; selected: number; label?: ReactNode; onSelect: (pinId: number) => void }

type Props = { src: string; thumb?: string; label: string; overlay?: Overlay; pins?: StagePins; children?: ReactNode }

const none: Size = { width: 0, height: 0 }
const noDots: SheetDot[] = []
const tapReach = 8
const dotReach = 24
const dotCrowd = 16
const dotLift = 10
const wheelStep = 0.0016
const slideStep = 5

function useElementSize(element: { current: HTMLElement | null }): Size {
  const [size, setSize] = useState(none)
  useLayoutEffect(() => {
    const shown = element.current
    if (!shown) {
      return undefined
    }
    const measure = () => setSize({ width: shown.clientWidth, height: shown.clientHeight })
    measure()
    if (typeof ResizeObserver !== 'function') {
      return undefined
    }
    const observer = new ResizeObserver(measure)
    observer.observe(shown)
    return () => observer.disconnect()
  }, [element])
  return size
}

function SheetStage({ src, thumb, label, overlay, pins, children }: Props) {
  const stage = useRef<HTMLDivElement>(null)
  const size = useElementSize(stage)
  const [image, setImage] = useState(none)
  const [oldImage, setOldImage] = useState(none)
  const [failed, setFailed] = useState(false)
  const [view, setView] = useState<View>(wholeSheet)
  const fit = sheetFit(size, image)
  const most = mostZoom(fit, image)
  const shown = keptOnStage(view, size, fit)
  const zoomedIn = shown.zoom > 1.01
  const given = pins?.dots ?? noDots
  const dots = useMemo(
    () => (oldImage.width > 0 && image.width > 0 && !sameShape(oldImage, image) ? given.map((dot) => (dot.look === 'before' ? { ...dot, ...placeInside(dot, oldImage, image) } : dot)) : given),
    [given, oldImage, image],
  )
  const latest = useRef(shown)
  const pointers = useRef(new Map<number, Point>())
  const moved = useRef(false)
  const lastTap = useRef<Tap | null>(null)

  useLayoutEffect(() => {
    latest.current = shown
  })

  function show(next: View) {
    const kept = keptOnStage(next, size, fit)
    latest.current = kept
    setView(kept)
  }

  const zoomTo = (at: Point, zoom: number) => show(zoomedAt(latest.current, at, Math.min(Math.max(zoom, 1), most)))
  const centre = { x: size.width / 2, y: size.height / 2 }

  function pointIn({ clientX, clientY }: { clientX: number; clientY: number }): Point {
    const box = stage.current?.getBoundingClientRect()
    return { x: clientX - (box?.left ?? 0), y: clientY - (box?.top ?? 0) }
  }

  const handleWheel = useLatestCallback((event: WheelEvent) => {
    if (event.ctrlKey || isWideScreen()) {
      event.preventDefault()
      zoomTo(pointIn(event), latest.current.zoom * Math.exp(-event.deltaY * wheelStep * (event.ctrlKey ? 5 : 1)))
    }
  })

  useEffect(() => {
    const element = stage.current
    const holdPage = (event: TouchEvent) => event.touches.length > 1 && event.cancelable && event.preventDefault()
    element?.addEventListener('wheel', handleWheel, { passive: false })
    element?.addEventListener('touchstart', holdPage, { passive: false })
    element?.addEventListener('touchmove', holdPage, { passive: false })
    return () => {
      element?.removeEventListener('wheel', handleWheel)
      element?.removeEventListener('touchstart', holdPage)
      element?.removeEventListener('touchmove', holdPage)
    }
  }, [handleWheel])

  function handleDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || (event.target as Element).closest('a, button, [role="slider"]')) {
      return
    }
    if (zoomedIn || overlay) {
      event.stopPropagation()
      event.currentTarget.setPointerCapture?.(event.pointerId)
    }
    if (event.isPrimary) {
      pointers.current.clear()
    }
    moved.current = pointers.current.size > 0
    pointers.current.set(event.pointerId, pointIn(event))
  }

  function handleMove(event: PointerEvent<HTMLDivElement>) {
    const from = pointers.current.get(event.pointerId)
    if (!from) {
      return
    }
    const to = pointIn(event)
    if (pointers.current.size > 1) {
      const other = [...pointers.current].find(([id]) => id !== event.pointerId)?.[1] ?? from
      const before = middle(from, other)
      const after = middle(to, other)
      const zoom = latest.current.zoom * (distance(to, other) / Math.max(distance(from, other), 1))
      const pinched = zoomedAt(latest.current, before, Math.min(Math.max(zoom, 1), most))
      show({ ...pinched, x: pinched.x + after.x - before.x, y: pinched.y + after.y - before.y })
      pointers.current.set(event.pointerId, to)
      return
    }
    if (!moved.current && distance(from, to) < tapReach) {
      return
    }
    moved.current = true
    if (latest.current.zoom > 1.01) {
      show({ ...latest.current, x: latest.current.x + to.x - from.x, y: latest.current.y + to.y - from.y })
    }
    pointers.current.set(event.pointerId, to)
  }

  function selectAt(tap: Point, { selected, onSelect }: StagePins) {
    const near = dotsNear(dots, { x: tap.x, y: tap.y + dotLift }, (dot) => onScreen(dot, latest.current, fit), dotReach, dotCrowd)
    const needed = spreadZoom(near, fit, dotCrowd)
    if (near.length > 1 && needed <= most) {
      const middleOf = (axis: 'x' | 'y') => near.reduce((sum, dot) => sum + dot[axis], 0) / near.length
      show(centredOn({ x: middleOf('x'), y: middleOf('y') }, Math.max(needed, latest.current.zoom), size, fit))
      return
    }
    const already = near.findIndex(({ pinId }) => pinId === selected)
    onSelect(near.length > 0 ? near[(already + 1) % near.length].pinId : 0)
  }

  function handleUp(event: PointerEvent<HTMLDivElement>) {
    if (!pointers.current.delete(event.pointerId) || pointers.current.size > 0 || moved.current || event.type !== 'pointerup') {
      return
    }
    const tap = { ...pointIn(event), at: event.timeStamp }
    if (isDoubleTap(lastTap.current, tap)) {
      lastTap.current = null
      zoomTo(tap, latest.current.zoom > 1.01 ? 1 : closeUpZoom(size, fit, most))
      return
    }
    lastTap.current = tap
    if (pins) {
      selectAt(tap, pins)
    }
  }

  function handleKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.target !== event.currentTarget) {
      return
    }
    if (event.key === '+' || event.key === '=') {
      zoomTo(centre, latest.current.zoom * 1.5)
    } else if (event.key === '-') {
      zoomTo(centre, latest.current.zoom / 1.5)
    } else if (event.key === '0') {
      show(wholeSheet)
    } else {
      return
    }
    event.preventDefault()
  }

  function reportShape(old: Size, now: Size) {
    if (old.width > 0 && now.width > 0) {
      overlay?.onShape?.(sameShape(old, now))
    }
  }

  function handleOldLoad({ currentTarget }: SyntheticEvent<HTMLImageElement>) {
    const old = { width: currentTarget.naturalWidth, height: currentTarget.naturalHeight }
    setOldImage(old)
    reportShape(old, image)
  }

  function handleLoad({ currentTarget }: SyntheticEvent<HTMLImageElement>) {
    const size = { width: currentTarget.naturalWidth, height: currentTarget.naturalHeight }
    setImage(size)
    setFailed(false)
    reportShape(oldImage, size)
  }

  const placed = { width: fit.width * shown.zoom, height: fit.height * shown.zoom, transform: `translate(${shown.x}px, ${shown.y}px)` }
  const ready = fit.width > 0

  const labelled = dots.filter(({ pinId }) => pinId === pins?.selected).at(-1)
  const labelAt = labelled && onScreen(labelled, shown, fit)
  const labelShown = ready && labelAt && labelAt.x >= 0 && labelAt.x <= size.width && labelAt.y >= 0 && labelAt.y <= size.height
  const labelBelow = labelAt && labelAt.y < size.height / 2

  function slideTo(at: number) {
    overlay?.onSlide?.(Math.min(Math.max(Math.round(at), 0), 100))
  }

  return (
    <div
      ref={stage}
      className={`sheet-stage${zoomedIn || overlay ? ' sheet-stage--held' : ''}`}
      role="group"
      aria-label={label}
      tabIndex={0}
      onPointerDown={handleDown}
      onPointerMove={handleMove}
      onPointerUp={handleUp}
      onPointerCancel={handleUp}
      onKeyDown={handleKey}
      style={thumb && !ready ? { backgroundImage: `url("${thumb}")` } : undefined}
    >
      {src && <img className="sheet-stage__image" src={src} alt={label} draggable={false} style={ready ? placed : { opacity: 0 }} onLoad={handleLoad} onError={() => setFailed(true)} />}
      {overlay && ready && (
        <div className="sheet-stage__over" style={{ '--at': `${overlay.at}%` } as CSSProperties}>
          <div className="sheet-stage__clip">
            <div className="sheet-stage__sheet" style={placed}>
              <img src={overlay.src} alt={overlay.label} draggable={false} onLoad={handleOldLoad} />
            </div>
          </div>
          {overlay.onSlide && (
            <span
              className="compare__tape"
              role="slider"
              tabIndex={0}
              aria-label="左右拖曳，比較兩版"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={overlay.at}
              aria-valuetext={`${overlay.label} ${overlay.at}%`}
              onPointerDown={(event) => event.currentTarget.setPointerCapture?.(event.pointerId)}
              onPointerMove={(event) => event.currentTarget.hasPointerCapture?.(event.pointerId) && slideTo((pointIn(event).x / Math.max(size.width, 1)) * 100)}
              onKeyDown={(event) => {
                const step = { ArrowLeft: -slideStep, ArrowRight: slideStep }[event.key]
                if (step) {
                  event.preventDefault()
                  event.stopPropagation()
                  slideTo(overlay.at + step)
                }
              }}
            />
          )}
        </div>
      )}
      {ready && dots.length > 0 && (
        <div className="sheet-stage__dots" style={placed}>
          <SheetDots dots={dots} selected={pins?.selected ?? 0} />
        </div>
      )}
      {labelShown && pins?.label && (
        <div
          className={`sheet-label${labelBelow ? ' sheet-label--below' : ''}`}
          role="status"
          style={{ left: labelAt.x, top: labelAt.y, '--shift': `${(-labelAt.x / size.width) * 100}%` } as CSSProperties}
        >
          {pins.label}
        </div>
      )}
      {failed && (
        <p className="sheet-stage__state" role="alert">
          圖面打不開，請檢查網路再試。
        </p>
      )}
      {zoomedIn && (
        <button type="button" className="sheet-stage__whole" onClick={() => show(wholeSheet)}>
          全圖
        </button>
      )}
      {!zoomedIn && children}
    </div>
  )
}

export default SheetStage
