import { type RefObject, useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef } from 'react'
import { isComposing } from './keyPress.ts'

export type TileBox = Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>

const middle = ({ left, right }: TileBox) => (left + right) / 2

export function tileBeside(boxes: TileBox[], at: number, key: string): number | null {
  if (key === 'ArrowLeft' || key === 'ArrowRight') {
    const next = at + (key === 'ArrowLeft' ? -1 : 1)
    return boxes[next] ? next : null
  }
  if (key !== 'ArrowUp' && key !== 'ArrowDown') {
    return null
  }
  const from = boxes[at]
  const slack = 1
  const away = (box: TileBox) => (key === 'ArrowUp' ? from.top - box.bottom : box.top - from.bottom)
  const reachable = boxes.map((box, index) => ({ index, rows: away(box), aside: Math.abs(middle(box) - middle(from)) })).filter(({ rows }) => rows >= -slack)
  const nearest = Math.min(...reachable.map(({ rows }) => rows))
  const [best] = reachable.filter(({ rows }) => rows <= nearest + slack).sort((a, b) => a.aside - b.aside)
  return best?.index ?? null
}

type Options = { grid: RefObject<HTMLElement | null>; opened: number | null; enabled: boolean; onClose: () => void }

const typingPlaces = 'input, textarea, select, [aria-modal]'

export function useTileGrid({ grid, opened, enabled, onClose }: Options): (id: number) => void {
  const kept = useRef<{ tile: Element; top: number } | null>(null)

  const press = useEffectEvent((event: KeyboardEvent) => {
    const target = event.target instanceof Element ? event.target : null
    if (event.defaultPrevented || isComposing(event) || event.altKey || event.ctrlKey || event.metaKey || !target || target.closest(typingPlaces) || document.querySelector('[aria-modal]')) {
      return
    }
    if (event.key === 'Escape' && opened !== null) {
      event.preventDefault()
      onClose()
      return
    }
    const tiles = [...(grid.current?.querySelectorAll<HTMLElement>('[data-tile]') ?? [])]
    const at = tiles.findIndex((tile) => (opened === null ? tile === target : tile.dataset.tile === String(opened)))
    const next = at < 0 ? null : tileBeside(tiles.map((tile) => tile.getBoundingClientRect()), at, event.key)
    if (next === null) {
      return
    }
    event.preventDefault()
    tiles[next].focus({ preventScroll: true })
    tiles[next].scrollIntoView?.({ block: 'nearest' })
    if (opened !== null) {
      tiles[next].click()
    }
  })

  useEffect(() => {
    if (!enabled) {
      return
    }
    const listener = (event: KeyboardEvent) => press(event)
    document.addEventListener('keydown', listener)
    return () => document.removeEventListener('keydown', listener)
  }, [enabled])

  const beside = opened !== null
  useLayoutEffect(() => {
    if (kept.current?.tile.isConnected) {
      window.scrollBy?.({ top: kept.current.tile.getBoundingClientRect().top - kept.current.top, behavior: 'instant' })
    }
    kept.current = null
  }, [beside])

  return useCallback(
    (id: number) => {
      const tile = grid.current?.querySelector(`[data-tile="${id}"]`)
      kept.current = tile ? { tile, top: tile.getBoundingClientRect().top } : null
    },
    [grid],
  )
}
