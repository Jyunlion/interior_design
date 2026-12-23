import type { CrewNeighbor } from '../api/types.ts'

export type NeighborState = { text: string; badge: string }

export function neighborState(neighbor: CrewNeighbor, today: string): NeighborState {
  if (neighbor.status === 'done') {
    return { text: '已完工', badge: 'confirmed' }
  }
  if (neighbor.status === 'rework') {
    return { text: '補做中，還沒完工', badge: 'warning' }
  }
  if (neighbor.endsOn < today) {
    return { text: '未回報完工', badge: 'warning' }
  }
  if (neighbor.startsOn <= today) {
    return { text: '進行中', badge: 'sent' }
  }
  if (neighbor.status === 'confirmed') {
    return { text: '已確認進場', badge: 'neutral' }
  }
  return { text: '未確認', badge: 'warning' }
}
