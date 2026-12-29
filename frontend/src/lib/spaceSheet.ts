import type { Cabinet, CaseSpaces, ClientItem, Door, Aircon, Light, Need, Outlet, SpaceChoice, SpaceSheet, SurfaceFinish, SurfaceKey } from '../api/types.ts'
import { cabinetMissing, isRequested } from './cabinets.ts'
import { itemPath } from './planPins.ts'
import { doorMissing, doorSizeMissing, isRequestedDoor, swingMissing } from './doors.ts'
import { airconMissing } from './aircons.ts'
import { isRequestedAircon } from './airconUnits.ts'
import { isRequestedLight, lengthMissing, lightMissing } from './lights.ts'
import { outletMissing, requestedKind } from './outlets.ts'
import { selectionPath } from './selections.ts'
import { type FinishState, type FinishView, stateLabels, surfaceKeys, surfaceLabels, viewSurface } from './surfaces.ts'
import { listPath, itemSizesPath } from './casePlaces.ts'

export type SurfaceRowView = { key: string; surface: SurfaceKey; label: string; view: FinishView; photo: number | null; to: string }

export type SpaceGap = { key: string; label: string; names: string[]; brief: string[]; to: string }

export type SpaceView = {
  sheet: SpaceSheet
  surfaces: SurfaceRowView[]
  choices: SpaceChoice[]
  settled: number
  total: number
  gaps: SpaceGap[]
  cover: number | null
  absent: SpacePart[]
}

export type SpacePart = 'need' | 'material' | 'cabinet' | 'outlet' | 'light' | 'door' | 'aircon' | 'photo'

const settledStates: readonly FinishState[] = ['skipped', 'confirmed', 'own']

const isSettled = (state: FinishState) => settledStates.includes(state)

export const isDecision = ({ priority }: Pick<Need, 'priority'>) => priority !== 'fact'

export const cabinetUndecided = (cabinet: Cabinet) => cabinetMissing(cabinet).length > 0

export const outletUndecided = (outlet: Outlet) => outletMissing(outlet).length > 0

export const lightUndecided = (light: Light) => lightMissing(light).length > 0

export const doorUndecided = (door: Door) => doorMissing(door).length > 0

export const doorName = ({ place, kind }: Pick<Door, 'place' | 'kind'>) => place || kind

export const airconUndecided = (aircon: Aircon) => airconMissing(aircon).length > 0

export const airconName = ({ kind }: Pick<Aircon, 'kind'>) => (/冷氣/.test(kind) ? kind : `${kind}冷氣`)

export const lightName = ({ purpose, kind }: Pick<Light, 'purpose' | 'kind'>) => purpose || kind

const latinEnd = /[\x21-\x7e]$/

const about = (name: string, what: string) => `${name}${latinEnd.test(name) ? ' ' : ''}${what}`

export const outletName = ({ purpose, kind }: Pick<Outlet, 'purpose' | 'kind'>) => purpose || kind

function surfacePath(caseId: number, room: string, surface: SurfaceKey, finish: SurfaceFinish | null): string {
  return finish ? `/cases/${caseId}/surfaces?item=${finish.id}` : `/cases/${caseId}/surfaces?room=${encodeURIComponent(room)}&surface=${surface}`
}

function mergedFinishes(sheet: SpaceSheet, room: string): SurfaceFinish[] {
  const taken = new Set<string>()
  const ownFirst = [...sheet.surfaces].sort((a, b) => Number(b.space === room) - Number(a.space === room))
  return ownFirst.map((finish) => {
    const place = `${finish.surface}\n${finish.part}`
    const part = taken.has(place) ? [finish.space, finish.part].filter(Boolean).join(' ') : finish.part
    taken.add(place)
    return { ...finish, space: room, part }
  })
}

function surfaceRows(caseId: number, sheet: SpaceSheet, choices: SpaceChoice[], scheduled: boolean): SurfaceRowView[] {
  if (!scheduled || (sheet.rooms.length === 0 && sheet.surfaces.length === 0)) {
    return []
  }
  const room = sheet.rooms[0]?.name ?? sheet.surfaces[0].space
  const rooms = sheet.rooms.map((measured) => ({ ...measured, name: room }))
  const schedule = { rooms, choices, finishes: mergedFinishes(sheet, room) }
  return surfaceKeys.flatMap((surface) => {
    const { main, parts } = viewSurface(schedule, room, surface)
    return [main, ...parts]
      .filter(({ state }) => state !== 'covered')
      .map((view) => ({
        key: `${surface}-${view.finish?.id ?? 'none'}`,
        surface,
        label: [surfaceLabels[surface], view.part].filter(Boolean).join(' '),
        view,
        photo: choices.find(({ id }) => id === view.choice?.id)?.photoIds[0] ?? null,
        to: surfacePath(caseId, room, surface, view.finish),
      }))
  })
}

type Unsettled = { key: string; label: string; name: string; brief: string; to: string }

function materialGap(state: FinishState, name: string, to: string): Unsettled {
  return { key: state, label: stateLabels[state].label, name, brief: name, to }
}

function groupGaps(unsettled: Unsettled[]): SpaceGap[] {
  const groups = new Map<string, SpaceGap>()
  for (const { key, label, name, brief, to } of unsettled) {
    const group = groups.get(key) ?? { key, label, names: [], brief: [], to }
    group.names.push(name)
    group.brief.push(brief)
    groups.set(key, group)
  }
  return [...groups.values()]
}

function needGap(caseId: number, open: Need[]): SpaceGap[] {
  return open.length > 0 ? [{ key: 'need', label: '需求沒處理', names: open.map(({ text }) => text), brief: [`${open.length} 項需求`], to: `${listPath('needs', caseId)}?item=${open[0].id}` }] : []
}

export function coverOf({ boards, spots, sitePhotos }: Pick<SpaceSheet, 'boards' | 'spots' | 'sitePhotos'>): number | null {
  const [first] = boards.flatMap(({ items }) => items)
  return first?.photoId ?? spots.find(({ photos }) => photos.length > 0)?.photos.at(-1)?.id ?? sitePhotos[0]?.id ?? null
}

function sizedGaps(caseId: number, items: ClientItem[]): Unsettled[] {
  return items.filter(({ size }) => size.gaps.length > 0).map((item) => ({ key: 'item', label: '家電家具沒齊', name: item.name, brief: about(item.name, '尺寸'), to: itemSizesPath(caseId) }))
}

export type SpacesAround = Pick<CaseSpaces, 'choices'> & { scheduled: boolean }

export const spacesAround = ({ choices, spaces }: Pick<CaseSpaces, 'choices' | 'spaces'>): SpacesAround => ({ choices, scheduled: spaces.some(({ surfaces }) => surfaces.length > 0) })

export function viewSpace(caseId: number, { choices, scheduled }: SpacesAround, sheet: SpaceSheet): SpaceView {
  const surfaces = surfaceRows(caseId, sheet, choices, scheduled)
  const onSurface = new Set(surfaces.map(({ view }) => view.choice?.id))
  const others = choices.filter(({ id }) => sheet.choices.includes(id) && !onSurface.has(id))
  const decisions = sheet.needs.filter(isDecision)
  const openNeeds = decisions.filter(({ status }) => status === 'open')
  const sized = sheet.items.filter(({ needsSize }) => needsSize)
  const unsettled: Unsettled[] = [
    ...surfaces.filter(({ view }) => !isSettled(view.state)).map(({ label, view, to }) => materialGap(view.state, label, to)),
    ...others.filter(({ status }) => status !== 'confirmed').map(({ id, item, location, status }) => materialGap(status, item || location, selectionPath(caseId, id))),
    ...sheet.cabinets.filter(cabinetUndecided).map((cabinet) => ({
      key: isRequested(cabinet) ? 'cabinet-asked' : 'cabinet',
      label: isRequested(cabinet) ? '業主想加櫃子' : '櫃子缺尺寸',
      name: cabinet.name,
      brief: isRequested(cabinet) ? cabinet.name : about(cabinet.name, '尺寸'),
      to: itemPath(caseId, { kind: 'cabinet', id: cabinet.id }),
    })),
    ...sheet.outlets.filter(outletUndecided).map((outlet) => ({
      key: outlet.kind === requestedKind ? 'outlet-asked' : 'outlet',
      label: outlet.kind === requestedKind ? '業主想加插座' : '插座沒定高度',
      name: outletName(outlet),
      brief: outlet.kind === requestedKind ? outletName(outlet) : about(outletName(outlet), '高度'),
      to: itemPath(caseId, { kind: 'outlet', id: outlet.id }),
    })),
    ...sheet.lights.filter(lightUndecided).map((light) => {
      const [key, label] = isRequestedLight(light) ? ['light-asked', '業主想加燈'] : lengthMissing(light) ? ['light', '燈條沒定長度'] : ['light-spec', '燈沒定瓦數或色溫']
      return { key, label, name: lightName(light), brief: isRequestedLight(light) ? light.purpose : about(lightName(light), lightMissing(light).join('和')), to: `${listPath('lights', caseId)}?item=${light.id}` }
    }),
    ...sheet.doors.filter(doorUndecided).map((door) => {
      const [key, label] = isRequestedDoor(door) ? ['door-asked', '業主想加門'] : doorSizeMissing(door) ? ['door', '門沒定尺寸'] : swingMissing(door) ? ['door-swing', '門沒定開向'] : ['door-fitting', '門沒定材質或鎖']
      return { key, label, name: doorName(door), brief: isRequestedDoor(door) ? door.place : about(doorName(door), doorMissing(door).join('和')), to: `${listPath('doors', caseId)}?item=${door.id}` }
    }),
    ...sheet.aircons.filter(airconUndecided).map((aircon) => {
      const requested = isRequestedAircon(aircon)
      const missing = airconMissing(aircon).join('和')
      return { key: requested ? 'aircon-asked' : 'aircon', label: requested ? '業主想加冷氣' : '冷氣還沒定完', name: requested ? aircon.place : airconName(aircon), brief: requested ? aircon.place : about(airconName(aircon), missing), to: `${listPath('aircons', caseId)}?item=${aircon.id}` }
    }),
    ...sizedGaps(caseId, sized),
  ]
  const total = surfaces.length + others.length + sheet.cabinets.length + sheet.outlets.length + sheet.lights.length + sheet.doors.length + sheet.aircons.length + sized.length + decisions.length
  const lists: [SpacePart, number][] = [
    ['need', sheet.needs.length],
    ['material', surfaces.filter(({ view }) => view.state !== 'unchosen').length + others.length],
    ['cabinet', sheet.cabinets.length],
    ['outlet', sheet.outlets.length],
    ['light', sheet.lights.length],
    ['door', sheet.doors.length],
    ['aircon', sheet.aircons.length],
    ['photo', sheet.spots.length + sheet.sitePhotos.length],
  ]
  return {
    sheet,
    surfaces,
    choices: others,
    settled: total - unsettled.length - openNeeds.length,
    total,
    gaps: [...groupGaps(unsettled), ...needGap(caseId, openNeeds)],
    cover: coverOf(sheet),
    absent: sheet.kind === 'room' ? lists.filter(([, count]) => count === 0).map(([kind]) => kind) : [],
  }
}

function briefOf({ key, brief }: SpaceGap, { surfaces }: Pick<SpaceView, 'surfaces'>): string[] {
  const nothingChosen = key === 'unchosen' && surfaces.length > 1 && surfaces.every(({ view }) => view.state === 'unchosen')
  return nothingChosen ? ['面材'] : brief
}

export function missingText(view: Pick<SpaceView, 'gaps' | 'surfaces'>, limit = 3): string {
  const names = [...new Set(view.gaps.flatMap((gap) => briefOf(gap, view)))]
  return names.length > limit ? `${names.slice(0, limit).join('、')}等 ${names.length} 項` : names.join('、')
}

const shortGaps: Record<string, string> = { cabinet: '櫃子尺寸', 'cabinet-asked': '業主想加的櫃子', outlet: '插座高度', 'outlet-asked': '業主想加的插座', light: '燈條長度', 'light-spec': '燈的瓦數色溫', 'light-asked': '業主想加的燈', door: '門的尺寸', 'door-swing': '門的開向', 'door-fitting': '門的材質和鎖', 'door-asked': '業主想加的門', aircon: '冷氣的規格', 'aircon-asked': '業主想加的冷氣', item: '家電家具尺寸', need: '需求' }

export function missingInShort(view: Pick<SpaceView, 'gaps' | 'surfaces'>): string {
  return view.gaps.flatMap((gap) => (gap.names.length > 1 && shortGaps[gap.key] ? [shortGaps[gap.key]] : briefOf(gap, view))).join('、')
}

export function onlyNamed({ sheet, settled, cover }: Pick<SpaceView, 'sheet' | 'settled' | 'cover'>): boolean {
  return sheet.kind === 'unplaced' || (sheet.rooms.length === 0 && settled === 0 && cover === null)
}

export function decidedFirst(views: SpaceView[]): SpaceView[] {
  const started = ({ settled, cover }: SpaceView) => settled > 0 || cover !== null
  return [...views].sort((a, b) => Number(a.sheet.kind === 'whole') - Number(b.sheet.kind === 'whole') || Number(started(b)) - Number(started(a)))
}

export function thingCount({ boards, needs, surfaces, choices, cabinets, outlets, lights, doors, aircons, items, quoteLines, punches, spots, sitePhotos }: SpaceSheet): number {
  return [boards, needs, surfaces, choices, cabinets, outlets, lights, doors, aircons, items, quoteLines, punches, spots, sitePhotos].reduce((sum, { length }) => sum + length, 0)
}

export function settledText({ sheet, settled, total }: Pick<SpaceView, 'sheet' | 'settled' | 'total'>): string {
  if (total === 0) {
    return thingCount(sheet) === 0 ? '還沒開始' : ''
  }
  return settled === total ? '都定了' : `定了 ${settled}／${total}`
}

export function otherNames({ name, names }: Pick<SpaceSheet, 'name' | 'names'>): string {
  const others = names.filter((written) => written !== name)
  return others.length > 0 ? `也寫成 ${others.join('、')}` : ''
}
