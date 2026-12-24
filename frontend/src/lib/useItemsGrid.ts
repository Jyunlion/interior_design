import type { ItemsGridProps } from '../components/desk/ItemsGrid.tsx'
import { deskPart, type DeskPart } from './deskPart.ts'

export type DeskGridState = DeskPart<ItemsGridProps>

export const useItemsGrid = deskPart<ItemsGridProps>(() => import('../components/desk/ItemsGrid.tsx'))
