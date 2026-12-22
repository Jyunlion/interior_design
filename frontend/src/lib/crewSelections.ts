import type { CrewSelectionCount, ShareCrewSelection } from '../api/types.ts'

export function crewSelectionLine(count?: CrewSelectionCount): string {
  if (!count) {
    return ''
  }
  const { confirmed, waiting } = count
  if (confirmed === 0) {
    return waiting > 0 ? `有 ${waiting} 項材料還在等業主確認，先不要施作（連結裡有列）。` : ''
  }
  const hold = waiting > 0 ? `；另有 ${waiting} 項還在等業主確認，先不要施作` : ''
  return `業主選定的材料也在連結裡，施作前請先對照${hold}。`
}

export function crewSelectionsMeta(selections: ShareCrewSelection[]): string {
  const waiting = selections.filter((selection) => selection.waiting).length
  return waiting > 0 ? `${waiting} 項先不要施作` : `${selections.length} 項`
}
