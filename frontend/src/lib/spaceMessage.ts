import type { CaseSpaces, SurfaceChoice } from '../api/types.ts'
import { withoutPrices } from './boardText.ts'
import { isRequested, sizeText } from './cabinets.ts'
import { specText } from './itemSizes.ts'
import { doorSizeMissing, doorSizeText, isRequestedDoor, swingText } from './doors.ts'
import { airconLinesText, airconMissing, coolingText } from './aircons.ts'
import { isRequestedAircon } from './airconUnits.ts'
import { amountText, isRequestedLight } from './lights.ts'
import { requestedKind } from './outlets.ts'
import { cabinetUndecided, doorName, doorUndecided, airconName, airconUndecided, isDecision, lightName, lightUndecided, outletName, outletUndecided, type SpaceView } from './spaceSheet.ts'
import { choiceSpec, type FinishState } from './surfaces.ts'
import { toCaseClient } from './myWords.ts'

type Part = 'settled' | 'asked' | 'open'

type Line = { part: Part; text: string }

const titles: Record<Part, string> = { settled: '已經定的', asked: '要請您決定的', open: '還在整理的' }

const parts: Part[] = ['settled', 'asked', 'open']

function materialLine(state: FinishState, name: string, what: string): Line {
  const named = [name, what].filter(Boolean).join('：')
  switch (state) {
    case 'confirmed':
    case 'own':
      return { part: 'settled', text: named }
    case 'waiting':
      return { part: 'asked', text: named.replace('讓業主選', '讓您選') }
    case 'unsigned':
      return { part: 'asked', text: `${named}（等您確認變更）` }
    case 'rejected':
      return { part: 'open', text: `${name}（再找別款給您看）` }
    case 'skipped':
      return { part: 'settled', text: `${name}：不做` }
    default:
      return { part: 'open', text: name }
  }
}

const choiceTexts = (choice: SurfaceChoice) => [choice.item, choiceSpec(choice)]

const withoutLabel = (texts: string[], label: string) => texts.filter((text) => text && text !== label).join(' ')

function linesOf({ sheet, surfaces, choices }: SpaceView): Line[] {
  const planned = sheet.needs.filter(isDecision)
  const fixedOutlets = sheet.outlets.filter((outlet) => !outletUndecided(outlet))
  const fixedLights = sheet.lights.filter((light) => !lightUndecided(light))
  return [
    ...sheet.boards.filter(({ decided }) => decided).map(({ title, option }): Line => ({ part: 'settled', text: `設計提案：${[title, option].filter(Boolean).join('・')}` })),
    ...surfaces.map(({ label, view }) => materialLine(view.state, label, view.choice ? withoutLabel(choiceTexts(view.choice), label) : view.title)),
    ...choices.map((choice) => materialLine(choice.status, choice.item || choice.location, choiceSpec(choice))),
    ...sheet.cabinets.map((cabinet): Line => (cabinetUndecided(cabinet) ? { part: 'open', text: isRequested(cabinet) ? `想加的櫃子：${cabinet.name}` : `${cabinet.name}的尺寸` } : { part: 'settled', text: `${cabinet.name}：${sizeText(cabinet)}` })),
    ...(fixedOutlets.length > 0 ? [{ part: 'settled' as const, text: `插座開關：${[...new Set(fixedOutlets.map(outletName))].join('、')}` }] : []),
    ...sheet.outlets.filter(outletUndecided).map((outlet): Line => ({ part: 'open', text: outlet.kind === requestedKind ? `想加的插座：${outletName(outlet)}` : `${outletName(outlet)}的插座高度` })),
    ...(fixedLights.length > 0 ? [{ part: 'settled' as const, text: `燈具：${fixedLights.map((light) => `${lightName(light)} ${amountText(light)}`).join('、')}` }] : []),
    ...sheet.lights.filter(lightUndecided).map((light): Line => ({ part: 'open', text: isRequestedLight(light) ? `想加的燈：${light.purpose}` : `${lightName(light)}的燈條長度` })),
    ...sheet.doors.map((door): Line => (doorUndecided(door) ? { part: 'open', text: isRequestedDoor(door) ? `想加的門：${door.place}` : `${doorName(door)}的${doorSizeMissing(door) ? '尺寸' : '開向'}` } : { part: 'settled', text: `${doorName(door)}：${doorSizeText(door)}，${swingText(door)}` })),
    ...sheet.aircons.map((aircon): Line => (airconUndecided(aircon) ? { part: 'open', text: isRequestedAircon(aircon) ? `想加的冷氣：${aircon.place}` : `${airconName(aircon)}的${airconMissing(aircon).join('、')}` } : { part: 'settled', text: `${airconName(aircon)}：${coolingText(aircon.coolingW)}，裝在${aircon.place}，${airconLinesText(aircon)}` })),
    ...sheet.items.filter(({ needsSize }) => needsSize).map(({ name, size }): Line => (size.gaps.length > 0 ? { part: 'asked', text: `${name}的尺寸` } : { part: 'settled', text: [name, specText(size)].filter(Boolean).join('：') })),
    ...planned.filter(({ status }) => status !== 'skipped').map(({ status, text }): Line => ({ part: status === 'planned' ? 'settled' : 'open', text })),
  ]
}

export function spaceMessage({ caseName, clientName }: Pick<CaseSpaces, 'caseName' | 'clientName'>, view: SpaceView): string {
  const lines = view.sheet.kind === 'unplaced' ? [] : linesOf(view).map(({ part, text }) => ({ part, text: withoutPrices(text) }))
  const written = parts.flatMap((part) => {
    const texts = [...new Set(lines.filter((line) => line.part === part && line.text).map(({ text }) => `・${text}`))]
    return texts.length > 0 ? [[titles[part], ...texts].join('\n')] : []
  })
  return written.length > 0 ? toCaseClient({ name: caseName, clientName }, [`「${caseName}」${view.sheet.name}目前的狀況：`, ...written].join('\n\n')) : ''
}
