import type { CabinetInput, DoorInput, LightInput, Need, Outlet, OutletInput } from '../api/types.ts'
import { cabinetDetails, isRequested, sizeMissing } from './cabinets.ts'
import { doorDetails, doorSizeMissing, isRequestedDoor, swingMissing } from './doors.ts'
import { isRequestedLight, lengthMissing, lightDetails } from './lights.ts'
import { mustsText, unsettledMusts } from './needs.ts'
import { landingsToCheck } from './needLandings.ts'
import { heightUndecided, requestedKind } from './outlets.ts'
import { type SharedSpecs, sharedSpecs, type Spec } from './sharedSpecs.ts'

export type SheetGap = { text: string; ids: number[] }

function sheetGap(ids: number[], text: (count: number) => string): SheetGap[] {
  return ids.length > 0 ? [{ text: text(ids.length), ids }] : []
}

function idsOf(rows: { id: number }[]): number[] {
  return rows.map(({ id }) => id)
}

export function cabinetGaps(cabinets: (CabinetInput & { id: number })[]): SheetGap[] {
  return [
    ...sheetGap(idsOf(cabinets.filter(isRequested)), (count) => `${count} 座業主想加的還沒填規格`),
    ...sheetGap(idsOf(cabinets.filter((cabinet) => !isRequested(cabinet) && sizeMissing(cabinet))), (count) => `${count} 座尺寸未定`),
  ]
}

export function sharedCabinetSpecs(cabinets: CabinetInput[]): SharedSpecs {
  return sharedSpecs(cabinets.filter((cabinet) => !isRequested(cabinet)).map(cabinetDetails))
}

export function outletGaps(lines: Pick<Outlet, 'id' | 'kind' | 'heightCm'>[]): SheetGap[] {
  return [
    ...sheetGap(idsOf(lines.filter(({ kind }) => kind === requestedKind)), (count) => `${count} 項業主想加的還沒填規格`),
    ...sheetGap(idsOf(lines.filter((line) => line.kind !== requestedKind && heightUndecided(line))), (count) => `${count} 項高度未定`),
  ]
}

export function sharedOutletSpecs(outlets: OutletInput[]): SharedSpecs {
  return sharedSpecs(outlets.filter(({ kind }) => kind !== requestedKind).map(outletNoteSpecs))
}

export function outletNoteSpecs({ note }: Pick<OutletInput, 'note'>): Spec[] {
  return note ? [{ label: '備註', text: note }] : []
}

export function lightGaps(lights: (LightInput & { id: number })[]): SheetGap[] {
  const planned = lights.filter((light) => !isRequestedLight(light))
  return [
    ...sheetGap(idsOf(lights.filter(isRequestedLight)), (count) => `${count} 項業主想加的還沒填規格`),
    ...sheetGap(idsOf(planned.filter(lengthMissing)), (count) => `${count} 條燈條還沒填長度`),
    ...sheetGap(idsOf(planned.filter(({ kelvin }) => kelvin === null)), (count) => `${count} 項色溫未定`),
  ]
}

export function sharedLightSpecs(lights: LightInput[]): SharedSpecs {
  return sharedSpecs(lights.filter((light) => !isRequestedLight(light)).map(lightDetails))
}

export function doorGaps(doors: (DoorInput & { id: number })[]): SheetGap[] {
  const planned = doors.filter((door) => !isRequestedDoor(door))
  return [
    ...sheetGap(idsOf(doors.filter(isRequestedDoor)), (count) => `${count} 項業主想加的還沒填規格`),
    ...sheetGap(idsOf(planned.filter(doorSizeMissing)), (count) => `${count} 項門洞尺寸未定`),
    ...sheetGap(idsOf(planned.filter(swingMissing)), (count) => `${count} 項開向未定`),
    ...sheetGap(idsOf(planned.filter(({ finish }) => !finish)), (count) => `${count} 項材質未定`),
    ...sheetGap(idsOf(planned.filter(({ lock }) => !lock)), (count) => `${count} 項門鎖未定`),
  ]
}

export function sharedDoorSpecs(doors: DoorInput[]): SharedSpecs {
  return sharedSpecs(doors.filter((door) => !isRequestedDoor(door)).map(doorDetails))
}

export function needGaps(needs: Need[]): SheetGap[] {
  const musts = unsettledMusts(needs)
  return [
    ...sheetGap(idsOf(musts), (count) => `${mustsText(musts)}還有 ${count} 項沒處理`),
    ...sheetGap(idsOf(landingsToCheck(needs.filter((need) => !musts.includes(need)))), (count) => `${count} 項需求接的東西改過或刪掉了`),
  ]
}

export function needsCount(needs: Need[]): string {
  const wishes = needs.filter((need) => need.priority !== 'fact' && need.status !== 'skipped')
  return wishes.length > 0 ? `排進設計 ${wishes.filter(({ status }) => status === 'planned').length}／${wishes.length}` : `${needs.length} 項`
}
