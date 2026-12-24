import { createElement } from 'react'
import type { DeskGridState } from '../lib/useItemsGrid.ts'
import type { ItemsGridProps } from './desk/ItemsGrid.tsx'

function DeskGrid({ grid, ...props }: ItemsGridProps & { grid: NonNullable<DeskGridState> }) {
  return grid === 'loading' ? <p className="muted">載入中…</p> : createElement(grid, props)
}

export default DeskGrid
