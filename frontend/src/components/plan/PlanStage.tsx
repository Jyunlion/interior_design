import { type KeyboardEvent, type Ref, type SyntheticEvent, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react'
import type { PlanPin, PlanPinKind } from '../../api/types.ts'
import {
  centredOn, clamped, clustered, distance, fitted, fraction, isOnPlan, loupeZoom, maxZoom, onPlan, onScreen, type Point, type Size, spreadZoom, type View, wholePlan, zoomedAt,
} from '../../lib/planView.ts'
import PlanMark from './PlanMark.tsx'
import { usePlanGestures } from './usePlanGestures.ts'

export type PlanStageHandle = { middle: () => Point; show: (point: Point) => void }

export type PlanDraft = { point: Point; kind?: PlanPinKind }

type Props = {
  ref?: Ref<PlanStageHandle>
  src: string
  label: string
  marks: PlanPin[]
  selected?: number
  fresh?: number[]
  draft?: PlanDraft
  onDraft?: (point: Point) => void
  onPoint?: (point: Point) => void
  onPins: (pins: PlanPin[]) => void
  onEmpty?: () => void
}

const none: Size = { width: 0, height: 0 }
const clusterReach = 26
const pinReach = 30
const draftReach = 44
const headHeight = 18
const closeUpZoom = 2.5
const nudge = 0.004
const panStep = 60
const loupeSize = 132
const arrows: Record<string, Point> = { ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 } }

function useStageSize(stage: { current: HTMLDivElement | null }): { size: Size; tallest: Size } {
  const [sizes, setSizes] = useState({ size: none, tallest: none })
  useLayoutEffect(() => {
    const element = stage.current
    if (!element) {
      return
    }
    const measure = () => {
      const size = { width: element.clientWidth, height: element.clientHeight }
      setSizes(({ tallest }) => ({ size, tallest: { width: size.width, height: tallest.width === size.width ? Math.max(tallest.height, size.height) : size.height } }))
    }
    measure()
    if (typeof ResizeObserver !== 'function') {
      return
    }
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [stage])
  return sizes
}

function PlanStage({ ref, src, label, marks, selected, fresh = [], draft, onDraft, onPoint, onPins, onEmpty }: Props) {
  const stage = useRef<HTMLDivElement>(null)
  const { size, tallest } = useStageSize(stage)
  const [image, setImage] = useState<Size>(none)
  const [failed, setFailed] = useState(false)
  const [view, setView] = useState<View>(wholePlan)
  const [dragging, setDragging] = useState(false)
  const latestView = useRef(view)
  const latestDraft = useRef(draft?.point)
  const fit = fitted(tallest, image)
  const most = maxZoom(fit, image)
  const shown = clamped(view, size, fit)
  const ready = fit.width > 0
  const limit = (zoom: number) => Math.min(Math.max(zoom, 1), most)

  useLayoutEffect(() => {
    latestView.current = shown
    latestDraft.current = draft?.point
  })

  function show(next: View) {
    const kept = clamped({ ...next, zoom: limit(next.zoom) }, size, fit)
    latestView.current = kept
    setView(kept)
  }

  const zoomTo = (at: Point, zoom: number) => show(zoomedAt(latestView.current, at, limit(zoom)))
  const zoomBy = (factor: number) => {
    const target = draft?.point ?? marks.find(({ id }) => id === selected)
    zoomTo(target ? onScreen(target, latestView.current, fit) : { x: size.width / 2, y: size.height / 2 }, latestView.current.zoom * factor)
  }

  function reveal(point: Point) {
    const at = onScreen(point, latestView.current, fit)
    const edge = 48
    if (at.x < edge || at.y < edge + headHeight || at.x > size.width - edge || at.y > size.height - edge / 2) {
      show(centredOn(point, latestView.current.zoom, size, fit))
    }
  }

  function moveDraft(point: Point) {
    const kept = { x: fraction(point.x), y: fraction(point.y) }
    latestDraft.current = kept
    onDraft?.(kept)
  }

  function pinsAt(at: Point): PlanPin[] {
    const nearest = groups
      .map((group) => ({ group, away: distance({ x: group.at.x, y: group.at.y - headHeight }, at) }))
      .sort((a, b) => a.away - b.away)[0]
    return nearest && nearest.away <= pinReach ? nearest.group.members : []
  }

  function openPins(pins: PlanPin[]) {
    const needed = spreadZoom(pins, fit, clusterReach)
    if (pins.length > 1 && needed <= most) {
      const centre = { x: pins.reduce((sum, pin) => sum + pin.x, 0) / pins.length, y: pins.reduce((sum, pin) => sum + pin.y, 0) / pins.length }
      show(centredOn(centre, limit(Math.max(needed, latestView.current.zoom * 1.5)), size, fit))
      return
    }
    onPins(pins)
  }

  function handleTap(at: Point) {
    const point = onPlan(at, latestView.current, fit)
    if (onPoint) {
      if (isOnPlan(point)) {
        onPoint(point)
      }
      return
    }
    const pins = pinsAt(at)
    if (pins.length > 0) {
      openPins(pins)
    } else {
      onEmpty?.()
    }
  }

  const gestures = usePlanGestures({
    stage,
    current: () => latestView.current,
    limit,
    show,
    zoomTo,
    grabs: (at) => {
      const point = latestDraft.current
      const tip = point && onScreen(point, latestView.current, fit)
      return Boolean(tip && onDraft && distance({ x: tip.x, y: tip.y - headHeight }, at) < draftReach)
    },
    onGrabbed: (by) => {
      const point = latestDraft.current
      if (point) {
        setDragging(true)
        const { zoom } = latestView.current
        moveDraft({ x: point.x + by.x / (fit.width * zoom), y: point.y + by.y / (fit.height * zoom) })
      }
    },
    onReleased: () => setDragging(false),
    onTap: handleTap,
  })

  function handleKey(event: KeyboardEvent) {
    const step = arrows[event.key]
    if (step && draft && onDraft) {
      moveDraft({ x: draft.point.x + (step.x * nudge) / shown.zoom, y: draft.point.y + (step.y * nudge) / shown.zoom })
    } else if (step) {
      show({ ...shown, x: shown.x - step.x * panStep, y: shown.y - step.y * panStep })
    } else if (event.key === '+' || event.key === '=') {
      zoomBy(1.5)
    } else if (event.key === '-') {
      zoomBy(1 / 1.5)
    } else {
      return
    }
    event.preventDefault()
  }

  useImperativeHandle(ref, () => ({
    middle: () => {
      const { x, y } = onPlan({ x: size.width / 2, y: size.height / 2 }, latestView.current, fit)
      return { x: fraction(x), y: fraction(y) }
    },
    show: (point) => show(centredOn(point, limit(Math.max(latestView.current.zoom, closeUpZoom)), size, fit)),
  }))

  const chosen = marks.find(({ id }) => id === selected)
  const keep = draft?.point ?? chosen
  const keepX = keep?.x
  const keepY = keep?.y
  const revealKept = useRef(reveal)
  useLayoutEffect(() => {
    revealKept.current = reveal
  })
  useEffect(() => {
    if (ready && !dragging && keepX !== undefined && keepY !== undefined) {
      revealKept.current({ x: keepX, y: keepY })
    }
  }, [ready, dragging, keepX, keepY, size.height, size.width])

  function handleLoad(event: SyntheticEvent<HTMLImageElement>) {
    const { naturalWidth, naturalHeight } = event.currentTarget
    setFailed(false)
    setImage({ width: naturalWidth, height: naturalHeight })
  }

  const groups = clustered(
    marks.map((mark) => ({ mark, at: onScreen(mark, shown, fit) })),
    clusterReach,
    (mark) => mark.id === selected,
  )
  const plan = { width: fit.width * shown.zoom, height: fit.height * shown.zoom }
  const draftAt = draft && onScreen(draft.point, shown, fit)
  return (
    <>
      <div className={`plan-stage${shown.zoom < 1.6 ? ' plan-stage--far' : ''}`}>
        <div ref={stage} className="plan-stage__surface" role="application" aria-label={label} tabIndex={0} onKeyDown={handleKey} {...gestures}>
          <img
            className="plan-stage__image"
            src={src}
            alt=""
            draggable={false}
            style={{ width: plan.width, height: plan.height, transform: `translate(${shown.x}px, ${shown.y}px)` }}
            onLoad={handleLoad}
            onError={() => setFailed(true)}
          />
          {ready &&
            groups.map(({ at, members }) => (
              <span
                key={members[0].id}
                className={`plan-pin${members.length > 1 ? ' plan-pin--many' : ''}${members[0].id === selected ? ' plan-pin--selected' : ''}${members.some(({ id }) => fresh.includes(id)) ? ' plan-pin--fresh' : ''}`}
                data-pin={members.map(({ number }) => number).join(' ')}
                style={{ left: at.x, top: at.y }}
              >
                {members.length > 1 ? `${members.length} 個` : <PlanMark kind={members[0].kind} number={members[0].number} stem />}
              </span>
            ))}
          {ready && draftAt && (
            <span className="plan-pin plan-pin--draft" data-pin="new" style={{ left: draftAt.x, top: draftAt.y }}>
              <PlanMark kind={draft.kind ?? 'new'} stem />
            </span>
          )}
        </div>
        {!ready && !failed && <p className="plan-stage__state">圖面載入中…</p>}
        {failed && (
          <p className="plan-stage__state" role="alert">
            圖面打不開，請檢查網路再試。
          </p>
        )}
        {dragging && draft && draftAt && (
          <span className={`plan-loupe${draftAt.x < size.width / 2 ? ' plan-loupe--right' : ''}`} aria-hidden="true">
            <img
              src={src}
              alt=""
              style={{
                width: plan.width * loupeZoom,
                height: plan.height * loupeZoom,
                transform: `translate(${loupeSize / 2 - draft.point.x * plan.width * loupeZoom}px, ${loupeSize / 2 - draft.point.y * plan.height * loupeZoom}px)`,
              }}
            />
          </span>
        )}
      </div>
      <div className="plan-zoom" role="group" aria-label="縮放">
        <button type="button" aria-label="縮小" disabled={!ready || shown.zoom <= 1} onClick={() => zoomBy(1 / 1.6)}>
          －
        </button>
        <button type="button" className="plan-zoom__all" disabled={!ready || shown.zoom <= 1} onClick={() => show(wholePlan)}>
          全圖
        </button>
        <button type="button" aria-label="放大" disabled={!ready || shown.zoom >= most} onClick={() => zoomBy(1.6)}>
          ＋
        </button>
      </div>
    </>
  )
}

export default PlanStage
