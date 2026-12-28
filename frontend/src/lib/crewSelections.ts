import type { CrewSelectionCount, ShareCrewSelection } from '../api/types.ts'

export const crewSwapHold = '業主想換這一項，先暫停，等設計師通知'

export function crewSelectionLine(count?: CrewSelectionCount): string {
  if (!count) {
    return ''
  }
  const { confirmed, waiting, unsigned = 0, changing = 0 } = count
  const heldCount = waiting + unsigned + changing
  const held = (unit: string) =>
    [...(waiting > 0 ? [`${waiting} ${unit}還在等業主確認`] : []), ...(changing > 0 ? [`${changing} ${unit}業主想換`] : []), ...(unsigned > 0 ? [`${unsigned} ${unit}款式定了、價錢還沒簽`] : [])].join('，')
  if (confirmed === 0) {
    return heldCount > 0 ? `有 ${held('項材料')}，先不要施作（連結裡有列）。` : ''
  }
  const hold = heldCount > 0 ? `；另有 ${held('項')}，先不要施作` : ''
  return `業主選定的材料也在連結裡，施作前請先對照${hold}。`
}

export function onHold(selection: ShareCrewSelection): boolean {
  return selection.waiting || Boolean(selection.changing || selection.priceUnsigned)
}

export function crewSelectionsMeta(selections: ShareCrewSelection[]): string {
  const held = selections.filter(onHold).length
  return held > 0 ? `${held} 項先不要施作` : `${selections.length} 項`
}
