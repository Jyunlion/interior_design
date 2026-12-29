import type { Selection, SurfaceSchedule } from '../api/types.ts'
import { lumpSumUnit, toDraftItems, type DraftItem } from './items.ts'
import { materialPlaces } from './materialWall.ts'
import { describes, itemSpace } from './selectionQuote.ts'

export function chosenLines(selections: Selection[], items: DraftItem[], surfaces?: SurfaceSchedule): DraftItem[] {
  const onSurfaces = new Set(surfaces?.finishes.map(({ selectionId }) => selectionId))
  const chosen = materialPlaces(selections, [])
    .map(({ current: [first] }) => first)
    .filter((selection) => selection.status === 'confirmed' && !selection.clientBuys && !selection.quoted && !onSurfaces.has(selection.id) && !items.some((item) => describes(selection, item)))
  return toDraftItems(
    chosen.map(({ location, item, trade, spec, quantityMilli = 0, unit = '' }) => {
      const space = itemSpace(location)
      const measured = quantityMilli > 0 && unit !== ''
      return { trade, name: [space ? '' : location, item].filter(Boolean).join(' '), unit: measured ? unit : lumpSumUnit, quantityMilli: measured ? quantityMilli : 1000, unitPrice: 0, brandModel: spec, note: '', ...(space ? { space } : {}) }
    }),
  ).map((line) => ({ ...line, unitPrice: '' }))
}
