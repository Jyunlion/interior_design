import type { Measurement } from '../api/types.ts'
import { formatQuantity } from './format.ts'
import { followsCaseArea, type DraftItem } from './items.ts'
import { isFlatWork, measuredQuantity } from './measuredLines.ts'
import { growsWithArea } from './pastQuote.ts'
import { roomsNamedIn } from './roomNames.ts'

export type QuantityScope = { areaPing: number; spaces: Measurement[]; space?: string }

type Work = Pick<DraftItem, 'name' | 'unit'>

function measuredIn(work: Work, { spaces, space }: QuantityScope): string {
  const place = space?.trim()
  const measured = measuredQuantity(work, place ? spaces.filter(({ name }) => name === place) : spaces)
  return measured === null ? '' : formatQuantity(measured)
}

function wholeArea(work: Work, { areaPing, spaces, space }: QuantityScope): string {
  const someRooms = spaces.length > 0 || Boolean(space?.trim()) || roomsNamedIn(work.name, []) !== null
  return !someRooms && areaPing > 0 && followsCaseArea(work) && isFlatWork(work.name) ? formatQuantity(Math.round(areaPing * 1000)) : ''
}

export function startingQuantity(work: Work, scope: QuantityScope): string {
  return growsWithArea(work.unit) ? measuredIn(work, scope) || wholeArea(work, scope) : '1'
}

export function quantitySource(item: Pick<DraftItem, 'name' | 'unit' | 'quantity' | 'space'>, scope: QuantityScope): '整案坪數' | '照丈量' | '' {
  const quantity = item.quantity.trim()
  const here = { ...scope, space: item.space }
  if (!quantity || !growsWithArea(item.unit)) {
    return ''
  }
  if (quantity === measuredIn(item, here)) {
    return '照丈量'
  }
  return quantity === wholeArea(item, here) ? '整案坪數' : ''
}
