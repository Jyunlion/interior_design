import { type MouseEvent, type PointerEvent, useRef, useState } from 'react'

const lockDistance = 10
const stepDistance = 56
const flickSpeed = 0.35
const edgeResistance = 0.25

type Start = { id: number; x: number; y: number; at: number; swiping: boolean }

type Options = { hasPrevious: boolean; hasNext: boolean; onStep: (step: -1 | 1) => void }

function zoomedIn(): boolean {
  return (window.visualViewport?.scale ?? 1) > 1.05
}

export function useSwipe({ hasPrevious, hasNext, onStep }: Options) {
  const [offset, setOffset] = useState<number | null>(null)
  const start = useRef<Start | null>(null)
  const swiped = useRef(false)

  function cancel() {
    start.current = null
    setOffset(null)
  }

  function onPointerDown(event: PointerEvent) {
    swiped.current = false
    if (!event.isPrimary || event.button !== 0 || zoomedIn()) {
      cancel()
      return
    }
    start.current = { id: event.pointerId, x: event.clientX, y: event.clientY, at: event.timeStamp, swiping: false }
  }

  function onPointerMove(event: PointerEvent) {
    const from = start.current
    if (!from || event.pointerId !== from.id) {
      return
    }
    const across = event.clientX - from.x
    if (!from.swiping) {
      if (Math.abs(across) < lockDistance || Math.abs(across) < Math.abs(event.clientY - from.y)) {
        return
      }
      from.swiping = true
      event.currentTarget.setPointerCapture?.(event.pointerId)
    }
    const blocked = across > 0 ? !hasPrevious : !hasNext
    setOffset(blocked ? across * edgeResistance : across)
  }

  function onPointerUp(event: PointerEvent) {
    const from = start.current
    cancel()
    if (!from?.swiping) {
      return
    }
    swiped.current = true
    const across = event.clientX - from.x
    const flicked = Math.abs(across) / Math.max(event.timeStamp - from.at, 1) > flickSpeed
    if (Math.abs(across) < stepDistance && !flicked) {
      return
    }
    if (across > 0 ? hasPrevious : hasNext) {
      onStep(across > 0 ? -1 : 1)
    }
  }

  function onClickCapture(event: MouseEvent) {
    if (swiped.current && event.detail > 0) {
      swiped.current = false
      event.preventDefault()
      event.stopPropagation()
    }
  }

  return { offset, handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: cancel, onClickCapture } }
}
