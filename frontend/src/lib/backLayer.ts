import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'

let closeOpenLayer: (() => void) | null = null

function layerOf(state: unknown): string | undefined {
  return (state as { layer?: string } | null)?.layer
}

function isLayer(state: unknown): boolean {
  return layerOf(state) !== undefined
}

function onLayerNow(name: string): boolean {
  return layerOf((window.history.state as { usr?: unknown } | null)?.usr) === name
}

export function movesOnlyLayer(from: unknown, to: unknown): boolean {
  if (isLayer(from) && !isLayer(to)) {
    closeOpenLayer?.()
  }
  return isLayer(from) || isLayer(to)
}

export function useBackLayer(name = 'sheet') {
  const [open, setOpen] = useState(() => onLayerNow(name))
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
    void navigate({ pathname, search, hash }, { state: { layer: name } })
    setOpen(true)
  }

  function close() {
    hide()
    if (onLayerNow(name)) {
      void navigate(-1)
    }
  }

  return { open, show, close, hide }
}
