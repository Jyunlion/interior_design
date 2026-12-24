import { type PointerEvent, type RefObject, useEffect, useRef } from 'react'
import { useLatestCallback } from '../../lib/useLatestCallback.ts'
import { distance, middle, type Point, type View, zoomedAt } from '../../lib/planView.ts'

const tapReach = 8
const wheelStep = 0.0016

type Gestures = {
  stage: RefObject<HTMLDivElement | null>
  current: () => View
  limit: (zoom: number) => number
  show: (view: View) => void
  zoomTo: (at: Point, zoom: number) => void
  grabs: (at: Point) => boolean
  onGrabbed: (by: Point) => void
  onReleased: () => void
  onTap: (at: Point) => void
}

type Touch = { pointers: Map<number, Point>; start: Point; moved: boolean; grabbed: boolean }

export function usePlanGestures({ stage, current, limit, show, zoomTo, grabs, onGrabbed, onReleased, onTap }: Gestures) {
  const touch = useRef<Touch>({ pointers: new Map(), start: { x: 0, y: 0 }, moved: false, grabbed: false })

  function pointIn(event: { clientX: number; clientY: number }): Point {
    const box = stage.current?.getBoundingClientRect()
    return { x: event.clientX - (box?.left ?? 0), y: event.clientY - (box?.top ?? 0) }
  }

  const handleWheel = useLatestCallback((event: WheelEvent) => {
    event.preventDefault()
    zoomTo(pointIn(event), current().zoom * Math.exp(-event.deltaY * wheelStep))
  })

  useEffect(() => {
    const element = stage.current
    element?.addEventListener('wheel', handleWheel, { passive: false })
    return () => element?.removeEventListener('wheel', handleWheel)
  }, [stage, handleWheel])

  function release() {
    if (touch.current.grabbed) {
      touch.current.grabbed = false
      onReleased()
    }
  }

  function handleDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) {
      return
    }
    const at = pointIn(event)
    const { pointers } = touch.current
    event.currentTarget.setPointerCapture?.(event.pointerId)
    if (pointers.size === 0) {
      touch.current = { ...touch.current, start: at, moved: false, grabbed: grabs(at) }
    } else {
      touch.current.moved = true
      release()
    }
    pointers.set(event.pointerId, at)
  }

  function handleMove(event: PointerEvent<HTMLDivElement>) {
    const { pointers, start, grabbed } = touch.current
    const from = pointers.get(event.pointerId)
    if (!from) {
      return
    }
    const to = pointIn(event)
    if (pointers.size > 1) {
      const other = [...pointers].find(([id]) => id !== event.pointerId)?.[1] ?? from
      const shift = { x: middle(to, other).x - middle(from, other).x, y: middle(to, other).y - middle(from, other).y }
      const view = current()
      const pinched = zoomedAt(view, middle(from, other), limit(view.zoom * (distance(to, other) / Math.max(distance(from, other), 1))))
      show({ ...pinched, x: pinched.x + shift.x, y: pinched.y + shift.y })
      pointers.set(event.pointerId, to)
      return
    }
    if (!touch.current.moved && distance(start, to) < tapReach) {
      return
    }
    touch.current.moved = true
    const by = { x: to.x - from.x, y: to.y - from.y }
    if (grabbed) {
      onGrabbed(by)
    } else {
      const view = current()
      show({ ...view, x: view.x + by.x, y: view.y + by.y })
    }
    pointers.set(event.pointerId, to)
  }

  function handleUp(event: PointerEvent<HTMLDivElement>) {
    const { pointers, moved, grabbed } = touch.current
    if (!pointers.delete(event.pointerId) || pointers.size > 0) {
      return
    }
    release()
    if (!moved && !grabbed && event.type === 'pointerup') {
      onTap(pointIn(event))
    }
  }

  return { onPointerDown: handleDown, onPointerMove: handleMove, onPointerUp: handleUp, onPointerCancel: handleUp }
}
