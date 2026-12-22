import type { CrewSelectionCount, ShareCrewSelection } from '../api/types.ts'

export function crewSelectionLine(count?: CrewSelectionCount): string {
  if (!count) {
    return ''
  }
  const { confirmed, waiting, unsigned = 0 } = count
  const held = (unit: string) =>
    [...(waiting > 0 ? [`${waiting} ${unit}還在等業主確認`] : []), ...(unsigned > 0 ? [`${unsigned} ${unit}款式定了、價錢還沒簽`] : [])].join('，')
  if (confirmed === 0) {
    return waiting + unsigned > 0 ? `有 ${held('項材料')}，先不要施作（連結裡有列）。` : ''
  }
  const hold = waiting + unsigned > 0 ? `；另有 ${held('項')}，先不要施作` : ''
  return `業主選定的材料也在連結裡，施作前請先對照${hold}。`
}

export function onHold(selection: ShareCrewSelection): boolean {
  return selection.waiting || Boolean(selection.priceUnsigned)
}

export function crewSelectionsMeta(selections: ShareCrewSelection[]): string {
  const held = selections.filter(onHold).length
  return held > 0 ? `${held} 項先不要施作` : `${selections.length} 項`
}
