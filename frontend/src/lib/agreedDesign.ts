import type { AgreedDesign, AgreedDocument, AgreedSelection, AgreedSpace, CabinetLine, ClientTodo, ClientTodoKind, DoorLine, AirconLine, FinalKind, LightLine, OutletLine, ShareView } from '../api/types.ts'
import { cabinetMissing, isRequested } from './cabinets.ts'
import { clientTodoSubject, clientTodoTitle, isExpired } from './clientTodoList.ts'
import { formatDate } from './format.ts'
import { doorCount, doorMissing, isRequestedDoor } from './doors.ts'
import { airconCount, airconMissing } from './aircons.ts'
import { isRequestedAircon } from './airconUnits.ts'
import { isRequestedLight, isStripLight, lightCount, lightMissing } from './lights.ts'
import { outletCount, outletMissing, requestedKind } from './outlets.ts'

type Progress = Pick<NonNullable<ShareView['progress']>, 'todos' | 'outlets' | 'cabinets' | 'lights' | 'doors' | 'aircons'>

export type OpenPart = { key: string; title: string; names: string; note: string; token?: string; onProgress?: boolean }

export type SettledDesign = { agreed: AgreedDesign; open: OpenPart[] }

type Placed<T> = { space: string; line: T }

const undecidedKinds: ReadonlySet<ClientTodoKind> = new Set(['selections', 'proposal', 'quote', 'change_order', 'needs', 'outlets', 'cabinets', 'lights', 'doors', 'aircons', 'drawing', 'item_sizes'])

const todoKindOf: Partial<Record<FinalKind, ClientTodoKind>> = { quote: 'quote', needs: 'needs', outlets: 'outlets', cabinets: 'cabinets', lights: 'lights', doors: 'doors', aircons: 'aircons', drawings: 'drawing', proposal: 'proposal' }

function placed<T>(spaces: AgreedSpace[], lines: (space: AgreedSpace) => T[]): Placed<T>[] {
  return spaces.flatMap((space) => lines(space).map((line) => ({ space: space.space, line })))
}

function beingRevised({ reopened, asked }: AgreedDocument): boolean {
  return Boolean(reopened || asked)
}

const outletUnfinished = (line: OutletLine) => outletMissing(line).length > 0
const cabinetUnfinished = (line: CabinetLine) => cabinetMissing(line).length > 0
const lightUnfinished = (line: LightLine) => lightMissing(line).length > 0
const doorUnfinished = (line: DoorLine) => doorMissing(line).length > 0
const airconUnfinished = (line: AirconLine) => airconMissing(line).length > 0

function openLineText(requested: boolean, asked: string, { kind, detail }: { kind: string; detail: string }, missing: string[]): string {
  return requested ? `${asked}（設計師整理中）` : `${kind}${detail && `・${detail}`}（${missing.join('、')}還沒定）`
}

function selectionSettled({ priceOpen, reopened }: AgreedSelection): boolean {
  return !priceOpen && !reopened
}

function todoOf(document: AgreedDocument, todos: ClientTodo[]): ClientTodo | undefined {
  const kind = todoKindOf[document.kind]
  const sameKind = todos.filter((todo) => todo.kind === kind)
  const nameOf = (todo: ClientTodo) => todo.title.replace(/ 第 \d+ 版$/, '')
  if (kind === 'drawing') {
    return sameKind.find((todo) => nameOf(todo) === document.title)
  }
  return sameKind.find((todo) => document.title.endsWith(nameOf(todo))) ?? sameKind[0]
}

function revisedPart(document: AgreedDocument, todo: ClientTodo | undefined): OpenPart {
  const before = `上次確認的是${document.version ? `第 ${document.version} 版` : '舊的內容'}${document.at ? `（${formatDate(document.at)}）` : ''}`
  return {
    key: `${document.kind}-${document.title}`,
    title: document.title,
    names: document.asked ? '您已請設計師修改' : '有新的一版等您確認',
    note: document.asked ? `改好會再請您確認。${before}。` : `${before}。`,
    token: todo?.token,
  }
}

function placeNames<T>(lines: Placed<T>[], name: (line: T) => string): string {
  return lines.map(({ space, line }) => `${space} ${name(line)}`).join('、')
}

function pricePart(waiting: Placed<AgreedSelection>[], sent: boolean, signed: boolean): OpenPart[] {
  if (waiting.length === 0) {
    return []
  }
  const note = sent ? '樣式選好了，價差寫在變更單裡，您簽了才算定案。' : `樣式選好了，價差還沒談定。設計師會${signed ? '傳變更單' : '寫進報價'}給您簽，現在不用做什麼。`
  return [{ key: `price-${sent}`, title: `選材的價差 ${waiting.length} 件`, names: placeNames(waiting, ({ item, spec }) => `${item}（${spec}）`), note }]
}

function selectionsPart(reopened: Placed<AgreedSelection>[], todo: ClientTodo | undefined): OpenPart[] {
  if (reopened.length === 0 && !todo) {
    return []
  }
  const before = placeNames(reopened, ({ item, spec }) => `${item}（上次選${spec}）`)
  const asked = (todo?.decisions ?? []).map(({ location, item }) => [location, item].filter(Boolean).join(' '))
  const others = asked.filter((name) => !reopened.some(({ space, line }) => name === `${space} ${line.item}`))
  return [
    {
      key: 'selections',
      title: `選材 ${todo?.count ?? reopened.length} 項等您挑`,
      names: [before, others.join('、')].filter(Boolean).join('、'),
      note: '',
      token: todo?.token,
    },
  ]
}

function unfinishedPart(key: 'outlets' | 'cabinets' | 'lights' | 'doors' | 'aircons', title: string, names: string, count: number, progress: Progress): OpenPart[] {
  return count === 0 ? [] : [{ key: `${key}-unfinished`, title, names, note: '等設計師補上，補好會再請您確認。', token: progress[key]?.token }]
}

function todoPart(todo: ClientTodo): OpenPart {
  return {
    key: `${todo.kind}-${todo.token ?? todo.id ?? todo.title}`,
    title: clientTodoTitle(todo),
    names: clientTodoSubject(todo),
    note: todo.asked ? '改好會再請您確認。' : isExpired(todo) ? '已經過了有效期限，請設計師更新後再簽。' : '',
    token: todo.token,
    onProgress: !todo.token,
  }
}

function settledSpace(space: AgreedSpace, revised: ReadonlySet<FinalKind>): AgreedSpace {
  return {
    ...space,
    selections: space.selections.filter(selectionSettled),
    cabinets: revised.has('cabinets') ? [] : space.cabinets.filter((line) => !cabinetUnfinished(line)),
    lights: revised.has('lights') ? [] : space.lights.filter((line) => !lightUnfinished(line)),
    doors: revised.has('doors') ? [] : space.doors.filter((line) => !doorUnfinished(line)),
    aircons: revised.has('aircons') ? [] : space.aircons.filter((line) => !airconUnfinished(line)),
    outlets: revised.has('outlets') ? [] : space.outlets.filter((line) => !outletUnfinished(line)),
  }
}

export function settledDesign(found: AgreedDesign, progress: Progress): SettledDesign {
  const revisedDocuments = found.documents.filter(beingRevised)
  const revised = new Set(revisedDocuments.map(({ kind }) => kind))
  const todos = progress.todos.filter(({ kind }) => undecidedKinds.has(kind))
  const selections = todos.find(({ kind }) => kind === 'selections')
  const revisions = revisedDocuments.map((document) => ({ document, todo: todoOf(document, todos) }))
  const signed = found.documents.some(({ kind }) => kind === 'quote')
  const listed = new Set([selections, ...revisions.map(({ todo }) => todo)])
  const priced = placed(found.spaces, (space) => space.selections.filter(({ priceOpen, reopened }) => priceOpen && !reopened))
  const outlets = revised.has('outlets') ? [] : placed(found.spaces, (space) => space.outlets.filter(outletUnfinished))
  const lights = revised.has('lights') ? [] : placed(found.spaces, (space) => space.lights.filter(lightUnfinished))
  const doors = revised.has('doors') ? [] : placed(found.spaces, (space) => space.doors.filter(doorUnfinished))
  const aircons = revised.has('aircons') ? [] : placed(found.spaces, (space) => space.aircons.filter(airconUnfinished))
  const cabinets = revised.has('cabinets') ? [] : placed(found.spaces, (space) => space.cabinets.filter(cabinetUnfinished))
  const unfinished: Partial<Record<FinalKind, number>> = { outlets: outlets.length, lights: lights.length, doors: doors.length, aircons: aircons.length, cabinets: cabinets.length }
  return {
    agreed: {
      spaces: found.spaces.map((space) => settledSpace(space, revised)).filter((space) => space.selections.length + space.cabinets.length + space.outlets.length + space.lights.length + space.doors.length + space.aircons.length > 0),
      sizes: found.sizes,
      documents: found.documents.filter((document) => !beingRevised(document)).map((document) => ({ ...document, undecided: unfinished[document.kind] || undefined })),
    },
    open: [
      ...selectionsPart(placed(found.spaces, (space) => space.selections.filter(({ reopened }) => reopened)), selections),
      ...revisions.map(({ document, todo }) => revisedPart(document, todo)),
      ...pricePart(priced.filter(({ line }) => line.priceSent), true, signed),
      ...todos.filter((todo) => !listed.has(todo)).map(todoPart),
      ...pricePart(priced.filter(({ line }) => !line.priceSent), false, signed),
      ...unfinishedPart('outlets', `開關插座 ${outlets.length} 項`, placeNames(outlets, (line) => openLineText(line.kind === requestedKind, line.purpose, { kind: line.kind, detail: line.purpose }, outletMissing(line))), outlets.length, progress),
      ...unfinishedPart('lights', `燈具 ${lights.length} 項`, placeNames(lights, (line) => openLineText(isRequestedLight(line), line.purpose, { kind: line.kind, detail: line.purpose }, lightMissing(line))), lights.length, progress),
      ...unfinishedPart('doors', `室內門 ${doors.length} 項`, placeNames(doors, (line) => openLineText(isRequestedDoor(line), line.place, { kind: line.kind, detail: line.place }, doorMissing(line))), doors.length, progress),
      ...unfinishedPart('aircons', `冷氣 ${aircons.length} 項`, placeNames(aircons, (line) => openLineText(isRequestedAircon(line), line.place, { kind: line.kind, detail: line.place }, airconMissing(line))), aircons.length, progress),
      ...unfinishedPart('cabinets', `櫃體 ${cabinets.length} 座`, placeNames(cabinets, (line) => openLineText(isRequested(line), line.name, { kind: line.name, detail: '' }, cabinetMissing(line))), cabinets.length, progress),
    ],
  }
}

export function spaceSummary({ selections, cabinets, outlets, lights, doors, aircons }: AgreedSpace): string {
  return [
    { name: '選材', count: selections.length },
    { name: '櫃體', count: cabinets.length },
    { name: '開關插座', count: outletCount(outlets) },
    { name: '燈具', count: lightCount(lights) + lights.filter(isStripLight).length },
    { name: '室內門', count: doorCount(doors) },
    { name: '冷氣', count: airconCount(aircons) },
  ]
    .filter(({ count }) => count > 0)
    .map(({ name, count }) => `${name} ${count}`)
    .join('・')
}
