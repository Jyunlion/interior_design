import type { CaseCrewAssignment, CrewPinChange } from '../api/types.ts'
import { kindLabel } from './planKinds.ts'
import { formatDay } from './dateText.ts'

const listedPins = 3
const longestName = 18

function grouped(changes: CrewPinChange[], keyOf: (change: CrewPinChange) => string): CrewPinChange[][] {
  const groups = new Map<string, CrewPinChange[]>()
  for (const change of changes) {
    groups.set(keyOf(change), [...(groups.get(keyOf(change)) ?? []), change])
  }
  return [...groups.values()]
}

function pinName({ number, space, title }: CrewPinChange): string {
  const letters = [...[space, title].filter(Boolean).join(' ')]
  const name = letters.length > longestName ? `${letters.slice(0, longestName).join('')}…` : letters.join('')
  return number ? `${number} 號 ${name}` : name
}

export const changeVerbs: Record<CrewPinChange['change'], string> = { added: '新增', moved: '移動', relinked: '改標', removed: '拿掉' }

const sameKind = ({ change, kind }: CrewPinChange) => `${change} ${kind}`

export function pinChangeLines(changes: CrewPinChange[]): string[] {
  return grouped(changes, (change) => `${change.groupId} ${sameKind(change)}`).map((group) => {
    const [{ drawing, change, kind }] = group
    const names = group.slice(0, listedPins).map(pinName).join('、')
    return `${drawing}${changeVerbs[change]} ${group.length} 個${kindLabel(kind)}位置：${names}${group.length > listedPins ? '等' : ''}`
  })
}

export function pinChangeSummary(changes: CrewPinChange[]): string {
  return grouped(changes, sameKind).map((group) => `${changeVerbs[group[0].change]} ${group.length} 個${kindLabel(group[0].kind)}`).join('、')
}

const changedOn = (crew: CaseCrewAssignment, groupId: number) => (crew.contentChange?.pins ?? []).filter((change) => change.groupId === groupId)

export function crewsMissingPins(crews: CaseCrewAssignment[], groupId: number): CaseCrewAssignment[] {
  return crews.filter((crew) => changedOn(crew, groupId).length > 0).sort((a, b) => a.startsOn.localeCompare(b.startsOn))
}

export const missingPinsText = (crew: CaseCrewAssignment, groupId: number) => `圖上${pinChangeSummary(changedOn(crew, groupId))}`

export function missingPinsStatus(crew: CaseCrewAssignment, groupId: number, today: string): string {
  return `${crew.startsOn <= today ? '施工中' : `${formatDay(crew.startsOn)}進場`}・${missingPinsText(crew, groupId)}`
}

export function changedPlans(changes: CrewPinChange[]): { documentId: number; title: string; pinIds: number[] }[] {
  const shown = changes.filter(({ change }) => change !== 'removed')
  return grouped(shown, ({ documentId }) => String(documentId)).map((group) => ({ documentId: group[0].documentId, title: group[0].drawing, pinIds: group.map(({ pinId }) => pinId) }))
}
