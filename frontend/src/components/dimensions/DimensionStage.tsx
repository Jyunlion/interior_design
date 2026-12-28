import { type KeyboardEvent, type PointerEvent as Press, useEffect, useRef, useState } from 'react'
import type { DimensionLine } from '../../api/types.ts'
import { type Box, drawnLines, imageBox, type Point, type Size } from '../../lib/dimensionLines.ts'
import { keepKeyboard } from '../../lib/focus.ts'
import { endOf, type LineEnd, movedEnd, movedLine, newLine } from '../../lib/photoDimensions.ts'
import DimensionLines from '../DimensionLines.tsx'

type Props = {
  url: string
  lines: DimensionLine[]
  selected: string
  mayDrawNext: () => boolean
  onSelect: (id: string) => void
  onDraw: (line: DimensionLine) => void
  onMove: (line: DimensionLine) => void
}

type Drag = { mode: 'draw' | 'move' | LineEnd; started: Point; origin: DimensionLine; line: DimensionLine; moving: boolean }

const roomyMargin = 14
const tightMargin = 6
const tightFrame = 260
const knobReach = 54
const knobEdge = 26
const leastReach = 46
const leastDrag = 14
const reachOfTap = 28
const loupeSize = 124
const loupeZoom = 2.4
const keyStep = 0.01
const steps: Record<string, Point> = { ArrowLeft: { x: -keyStep, y: 0 }, ArrowRight: { x: keyStep, y: 0 }, ArrowUp: { x: 0, y: -keyStep }, ArrowDown: { x: 0, y: keyStep } }

const clamp = (value: number, least: number, most: number) => Math.min(Math.max(value, least), most)

function placeIn(frame: Size, photo: Size): Box {
  const margin = frame.height < tightFrame ? tightMargin : roomyMargin
  const box = imageBox({ width: frame.width - margin * 2, height: frame.height - margin * 2 }, photo, 'contain')
  return { ...box, left: box.left + margin, top: box.top + margin }
}

function distanceTo(at: Point, from: Point, to: Point): number {
  const across = { x: to.x - from.x, y: to.y - from.y }
  const along = clamp(((at.x - from.x) * across.x + (at.y - from.y) * across.y) / (across.x ** 2 + across.y ** 2 || 1), 0, 1)
  return Math.hypot(at.x - from.x - across.x * along, at.y - from.y - across.y * along)
}

function knobPlace(end: Point, other: Point, frame: Size): Point {
  const length = Math.hypot(end.x - other.x, end.y - other.y) || 1
  const away = { x: ((end.x - other.x) / length) * knobReach, y: ((end.y - other.y) / length) * knobReach }
  const places = [away, { x: away.y, y: -away.x }, { x: -away.y, y: away.x }].map((by) => ({
    x: clamp(end.x + by.x, knobEdge, frame.width - knobEdge),
    y: clamp(end.y + by.y, knobEdge, frame.height - knobEdge),
  }))
  return places.find((place) => Math.hypot(place.x - end.x, place.y - end.y) > leastReach) ?? places[0]
}

function Loupe({ url, box, frame, at, other }: { url: string; box: Box; frame: Size; at: Point; other: Point }) {
  const middle = loupeSize / 2
  const width = box.width * loupeZoom
  const height = box.height * loupeZoom
  const onLeft = box.left + at.x * box.width > frame.width / 2
  return (
    <span className={`dimension-loupe${onLeft ? ' dimension-loupe--left' : ''}`} style={{ width: loupeSize, height: loupeSize }} aria-hidden="true">
      <img src={url} alt="" style={{ width, height, left: middle - at.x * width, top: middle - at.y * height }} />
      <svg width={loupeSize} height={loupeSize}>
        <path d={`M${middle} ${middle}l${(other.x - at.x) * width} ${(other.y - at.y) * height}`} />
        <circle cx={middle} cy={middle} r={5} />
      </svg>
    </span>
  )
}

function DimensionStage({ url, lines, selected, mayDrawNext, onSelect, onDraw, onMove }: Props) {
  const stage = useRef<HTMLDivElement>(null)
  const [frame, setFrame] = useState<Size | null>(null)
  const [photo, setPhoto] = useState<Size | null>(null)
  const [failed, setFailed] = useState(false)
  const [drag, setDrag] = useState<Drag | null>(null)
  const box = frame && photo && placeIn(frame, photo)
  const drawing = drag?.moving ? drag : null
  const shown = !drawing ? lines : drawing.mode === 'draw' ? [...lines, drawing.line] : lines.map((line) => (line.id === drawing.line.id ? drawing.line : line))
  const active = shown.find(({ id }) => id === (drawing ? drawing.line.id : selected))

  useEffect(() => {
    const element = stage.current
    if (!element) {
      return
    }
    const measure = () => setFrame({ width: element.clientWidth, height: element.clientHeight })
    measure()
    if (typeof ResizeObserver !== 'function') {
      return
    }
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const inStage = ({ clientX, clientY }: Press): Point => {
    const { left, top } = stage.current!.getBoundingClientRect()
    return { x: clientX - left, y: clientY - top }
  }
  const onPhoto = ({ x, y }: Point, { left, top, width, height }: Box): Point => ({ x: clamp((x - left) / width, 0, 1), y: clamp((y - top) / height, 0, 1) })

  function lineAt(at: Point): string {
    if (!box || !frame) {
      return ''
    }
    const near = drawnLines(lines, box, frame).map(({ id, from, to, tag }) => ({ id, away: Math.min(distanceTo(at, from, to), tag ? Math.hypot((at.x - tag.at.x) / 2, at.y - tag.at.y) : Infinity) }))
    const nearest = near.sort((a, b) => a.away - b.away)[0]
    return nearest && nearest.away <= reachOfTap ? nearest.id : ''
  }

  function holdsTag(at: Point): boolean {
    const tag = box && frame && drawnLines(lines, box, frame).find(({ id }) => id === selected)?.tag
    return Boolean(tag && Math.abs(at.x - tag.at.x) < 40 && Math.abs(at.y - tag.at.y) < 22)
  }

  function start(event: Press<HTMLElement>, end?: LineEnd) {
    if (!box || drag || !event.isPrimary || event.button !== 0) {
      return
    }
    event.stopPropagation()
    event.currentTarget.setPointerCapture?.(event.pointerId)
    const started = inStage(event)
    const point = onPhoto(started, box)
    const own = lines.find(({ id }) => id === selected)
    if (own && (end || holdsTag(started))) {
      setDrag({ mode: end ?? 'move', started, origin: own, line: own, moving: false })
    } else {
      const line = newLine(point, point)
      setDrag({ mode: 'draw', started, origin: line, line, moving: false })
    }
  }

  function move(event: Press) {
    if (!box || !drag || !event.isPrimary) {
      return
    }
    const now = inStage(event)
    const by = { x: now.x - drag.started.x, y: now.y - drag.started.y }
    if (!drag.moving && Math.hypot(by.x, by.y) < (drag.mode === 'draw' || drag.mode === 'move' ? leastDrag : 1)) {
      return
    }
    if (!drag.moving && drag.mode === 'draw' && !mayDrawNext()) {
      setDrag(null)
      return
    }
    const share = { x: by.x / box.width, y: by.y / box.height }
    if (drag.mode === 'draw') {
      setDrag({ ...drag, moving: true, line: movedEnd(drag.origin, 'to', onPhoto(now, box)) })
    } else if (drag.mode === 'move') {
      setDrag({ ...drag, moving: true, line: movedLine(drag.origin, share) })
    } else {
      const from = endOf(drag.origin, drag.mode)
      setDrag({ ...drag, moving: true, line: movedEnd(drag.origin, drag.mode, { x: from.x + share.x, y: from.y + share.y }) })
    }
  }

  function finish(event: Press) {
    if (!drag || !event.isPrimary) {
      return
    }
    setDrag(null)
    if (drag.moving) {
      const length = box ? Math.hypot((drag.line.toX - drag.line.fromX) * box.width, (drag.line.toY - drag.line.fromY) * box.height) : 0
      if (drag.mode !== 'draw') {
        onMove(drag.line)
      } else if (length >= leastDrag) {
        onDraw(drag.line)
      }
    } else if (drag.mode === 'draw') {
      onSelect(lineAt(drag.started))
    }
  }

  function nudge(event: KeyboardEvent, line: DimensionLine, end: LineEnd) {
    const step = steps[event.key]
    if (step) {
      event.preventDefault()
      const at = endOf(line, end)
      onMove(movedEnd(line, end, { x: at.x + step.x, y: at.y + step.y }))
    }
  }

  const pixel = ({ x, y }: Point): Point => (box ? { x: box.left + x * box.width, y: box.top + y * box.height } : { x: 0, y: 0 })
  const dragged = drawing && drawing.mode !== 'move' ? (drawing.mode === 'from' ? 'from' : 'to') : null

  return (
    <div
      ref={stage}
      className="dimension-stage"
      role="group"
      aria-label="照片，從一端拖到另一端畫尺寸線"
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={finish}
      onPointerCancel={() => setDrag(null)}
      onMouseDown={keepKeyboard}
    >
      <img
        src={url}
        alt=""
        draggable={false}
        style={box ? { left: box.left, top: box.top, width: box.width, height: box.height } : { visibility: 'hidden' }}
        onLoad={({ currentTarget: { naturalWidth: width, naturalHeight: height } }) => setPhoto(width > 0 && height > 0 ? { width, height } : null)}
        onError={() => setFailed(true)}
      />
      {failed && <p className="dimension-stage__hint">照片沒載入，連上網路再打開一次</p>}
      {box && frame && <DimensionLines lines={shown} box={box} frame={frame} selected={active?.id} />}
      {box && lines.length === 0 && !drawing && <p className="dimension-stage__hint">從一端拖到另一端</p>}
      {box && frame && active && drawing?.mode !== 'draw' &&
        (['from', 'to'] as const).map((end) => {
          const at = pixel(endOf(active, end))
          const place = knobPlace(at, pixel(endOf(active, end === 'from' ? 'to' : 'from')), frame)
          return (
            <button key={end} type="button" className="dimension-knob" style={{ left: place.x, top: place.y }} aria-label={`移動${active.label || '這條線'}的${end === 'from' ? '起點' : '終點'}`} onPointerDown={(event) => start(event, end)} onKeyDown={(event) => nudge(event, active, end)} />
          )
        })}
      {box && frame && active && dragged && <Loupe url={url} box={box} frame={frame} at={endOf(active, dragged)} other={endOf(active, dragged === 'from' ? 'to' : 'from')} />}
    </div>
  )
}

export default DimensionStage
