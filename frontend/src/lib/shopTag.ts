import type { Selection, SelectionSeen } from '../api/types.ts'
import { formatMoney } from './format.ts'

export const showroomPath = (caseId: number) => `/cases/${caseId}/showroom`

export const specOnTag = '型號見照片'

export function specMissing({ spec }: Pick<Selection, 'spec'>): boolean {
  return spec === specOnTag
}

export function seenPriceText(seen: Pick<SelectionSeen, 'price' | 'unit'> | undefined): string {
  return seen?.price ? `${formatMoney(seen.price)}${seen.unit && `／${seen.unit}`}` : ''
}

export function seenText(seen: SelectionSeen | undefined): string {
  return [seenPriceText(seen), seen?.vendor ?? ''].filter(Boolean).join('・')
}
