import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'

let closeOpenLayer: (() => void) | null = null

function isLayer(state: unknown): boolean {
  return (state as { layer?: boolean } | null)?.layer === true
}

function onLayerNow(): boolean {
  return isLayer((window.history.state as { usr?: unknown } | null)?.usr)
}

export function movesOnlyLayer(from: unknown, to: unknown): boolean {
  if (isLayer(from) && !isLayer(to)) {
    closeOpenLayer?.()
  }
  return isLayer(from) || isLayer(to)
}

export function useBackLayer() {
  const [open, setOpen] = useState(onLayerNow)
  const navigate = useNavigate()
  const hide = () => setOpen(false)

  useEffect(() => {
    closeOpenLayer = open ? () => setOpen(false) : null
    return () => {
      closeOpenLayer = null
    }
  }, [open])

  function show() {
    const { pathname, search, hash } = window.location
    void navigate({ pathname, search, hash }, { state: { layer: true } })
    setOpen(true)
  }

  function close() {
    hide()
    if (onLayerNow()) {
      void navigate(-1)
    }
  }

  return { open, show, close, hide }
}
