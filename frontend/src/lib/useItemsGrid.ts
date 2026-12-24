import { useEffect, useState, type ComponentType } from 'react'
import type { ItemsGridProps } from '../components/desk/ItemsGrid.tsx'
import { useWideScreen } from './useWideScreen.ts'

type Grid = ComponentType<ItemsGridProps>

let loaded: Grid | null = null

export type DeskGridState = Grid | 'loading' | null

export function useItemsGrid(): DeskGridState {
  const wide = useWideScreen()
  const [grid, setGrid] = useState<{ part: Grid | null } | null>(() => loaded && { part: loaded })

  useEffect(() => {
    if (!wide || grid) {
      return
    }
    let current = true
    import('../components/desk/ItemsGrid.tsx')
      .then((module) => {
        loaded = module.default
        return module.default
      })
      .catch(() => null)
      .then((part) => {
        if (current) {
          setGrid({ part })
        }
      })
    return () => {
      current = false
    }
  }, [wide, grid])

  if (!wide) {
    return null
  }
  return grid ? grid.part : 'loading'
}
