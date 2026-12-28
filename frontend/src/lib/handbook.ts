import type { Cabinet, CaseFurnishings, CaseSpaces, Door, Aircon, FinalDesign, Furnishing, HandbookAudience, HandbookChoices, HandbookPart, Light, Measurement, OpenFinalItem, Outlet, ProposalColor, SpaceChoice, SpaceSheet } from '../api/types.ts'
import { cabinetDetails, makingText, sizeText } from './cabinets.ts'
import { withoutPrices } from './boardText.ts'
import { furnishingsPath } from './casePlaces.ts'
import { finalKindNames, gapKind, gapScreen } from './finalDesign.ts'
import type { BookNeedGroup } from './needLandings.ts'
import { doorNameText, doorSizeText, swingText } from './doors.ts'
import { airconNameText, airconLinesText, coolingText } from './aircons.ts'
import { specText } from './itemSizes.ts'
import { amountText, powerText } from './lights.ts'
import { heightText as outletHeightText } from './outlets.ts'
import { isGenericTitle } from './proposalCaptions.ts'
import { pingAndHeight } from './spaceFacts.ts'
import { fromSpace } from './spacePaths.ts'
import { cabinetUndecided, doorUndecided, airconUndecided, lightUndecided, outletUndecided, spacesAround, type SpacesAround, type SpaceView, viewSpace } from './spaceSheet.ts'

export const handbookTitle = '設計定案說明書'

export const handbookParts: { part: HandbookPart; name: string }[] = [
  { part: 'photos', name: '照片與配色' },
  { part: 'materials', name: '材料' },
  { part: 'cabinets', name: '櫃體' },
  { part: 'doors', name: '室內門' },
  { part: 'aircons', name: '冷氣' },
  { part: 'lights', name: '燈具' },
  { part: 'outlets', name: '開關插座' },
  { part: 'furnishings', name: '軟裝' },
  { part: 'sizes', name: '家電尺寸' },
]

export type BookPhoto = { id: number; caption: string }
export type BookSwatch = { photoId: number; place: string; title: string; spec: string }
export type BookLine = { title: string; detail: string; value: string }
export type BookBlock = { part: HandbookPart; name: string; swatches: BookSwatch[]; lines: BookLine[] }
export type BookRoom = { key: string; name: string; facts: string; size: { lengthCm: number; widthCm: number } | null; photos: BookPhoto[]; colors: ProposalColor[]; blocks: BookBlock[] }
export type BookOpenItem = { key: string; title: string; label: string; paper: string; to: string }
export type BookOpenGroup = { room: string; name: string; items: BookOpenItem[] }
export type Book = { rooms: BookRoom[]; open: BookOpenGroup[] }
export type BookSources = { caseId: number; spaces: CaseSpaces; furnishings: Pick<CaseFurnishings, 'rooms'>; final: Pick<FinalDesign, 'open'> }

const mostPhotos = 3
const otherItems = '其他項目'

const phone = /(^|[^\dA-Za-z])(?:(?:電話|手機|聯絡|TEL|Tel|tel)\s*[:：]?\s*)?(?:\+886[\s-]?\d|\(?0\d{1,3}\)?)[\s-]?\d{3,4}[\s-]?\d{3,4}(?!\d)/gu

const inPattern = (text: string) => text.replace(/[\\^$.*+?()[\]{}|/-]/g, '\\$&')

function withoutClientName(text: string, clientName: string): string {
  const client = clientName.trim()
  const named = client.length >= 2 ? text.replaceAll(client, '業主') : text
  const [surname = ''] = client
  return surname ? named.replace(new RegExp(`${inPattern(surname)}\\p{Script=Han}{0,2}?(?:先生|小姐|太太|女士|媽媽|爸爸)`, 'gu'), '業主') : named
}

export function wordsFor(audience: HandbookAudience, clientName: string): (text: string) => string {
  return (text) => {
    const shown = withoutPrices(text.replace(phone, '$1')).trim()
    return audience === 'crew' ? withoutClientName(shown, clientName) : shown
  }
}

type Words = ReturnType<typeof wordsFor>

const roomKey = ({ name }: Pick<SpaceSheet, 'name'>) => name || otherItems

const joined = (parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join('・')

const line = (title: string, detail: string, value = ''): BookLine => ({ title, detail, value })

function photosOf({ name, boards }: SpaceSheet, words: Words): BookPhoto[] {
  const shown = boards.some(({ decided }) => decided) ? boards.filter(({ decided }) => decided) : boards
  return shown
    .flatMap(({ decided, items }) => items.filter(({ reaction }) => reaction !== 'dislike').map((item) => ({ ...item, decided })))
    .toSorted((a, b) => Number(b.cover ?? false) - Number(a.cover ?? false))
    .slice(0, mostPhotos)
    .map(({ photoId, title, spec, decided }) => {
      const named = isGenericTitle(title) || title.trim() === name ? '' : words([title, spec].filter(Boolean).join(' '))
      return { id: photoId, caption: joined([named, !decided && '還沒選定的提案']) }
    })
}

function colorsOf({ boards }: SpaceSheet): ProposalColor[] {
  const colors = boards.filter(({ decided }) => decided).flatMap((board) => board.colors)
  return [...new Map(colors.map((color) => [color.hex.toLowerCase(), color])).values()]
}

function placeInRoom({ name, names }: Pick<SpaceSheet, 'name' | 'names'>, location: string): string {
  const room = [name, ...names].find((written) => location.startsWith(written))
  return (room ? location.slice(room.length) : location).trim()
}

function materialsOf({ sheet, surfaces, choices }: SpaceView, words: Words): Omit<BookBlock, 'part' | 'name'> {
  const swatches = new Map<number, BookSwatch>()
  const lines: BookLine[] = []
  const add = (choice: SpaceChoice, place: string) => {
    const before = swatches.get(choice.id)
    const title = words(choice.item || choice.spec)
    const spec = choice.item ? words(choice.spec) : ''
    if (before) {
      before.place = joined([before.place, place])
    } else if (choice.photoIds.length > 0) {
      swatches.set(choice.id, { photoId: choice.photoIds[0], place, title, spec })
    } else {
      lines.push(line(place || title, place ? [title, spec].filter(Boolean).join(' ') : spec))
    }
  }
  for (const { label, view, photo } of surfaces) {
    if (view.state === 'skipped') {
      lines.push(line(label, '不做'))
    } else if (view.state === 'own') {
      lines.push(line(label, words(view.title)))
    } else if (view.state === 'confirmed' && view.choice) {
      add({ ...view.choice, photoIds: photo ? [photo] : [] }, label)
    }
  }
  for (const choice of choices) {
    if (choice.status === 'confirmed') {
      add(choice, words(placeInRoom(sheet, choice.location)))
    }
  }
  return { swatches: [...swatches.values()], lines }
}

function cabinetLine(cabinet: Cabinet, words: Words): BookLine {
  const details = cabinetDetails(cabinet).map(({ label, text }) => `${label} ${words(text)}`)
  return line(words(cabinet.name), joined([makingText(cabinet), ...details, words(cabinet.note)]), sizeText(cabinet))
}

function lightLine(light: Light, words: Words): BookLine {
  return line(light.kind, joined([words(light.purpose), powerText(light), words(light.model), light.hole && `開孔 ${light.hole}`, words(light.note)]), amountText(light))
}

function doorLine(door: Door, words: Words): BookLine {
  const { place, finish, lock, stopper, note } = door
  return line(doorNameText(door), joined([words(place), swingText(door), words(finish), lock && `鎖 ${words(lock)}`, stopper && `門止 ${words(stopper)}`, words(note)]), doorSizeText(door))
}

function airconLine(aircon: Aircon, words: Words): BookLine {
  const { place, outdoor, note } = aircon
  return line(airconNameText(aircon), joined([words(place), airconLinesText({ ...aircon, outdoor: words(outdoor) }), words(note)]), coolingText(aircon.coolingW))
}

function outletLine({ kind, purpose, quantity, heightCm, note }: Outlet, words: Words): BookLine {
  return line(words(purpose) || kind, joined([purpose && kind, words(note)]), joined([`×${quantity}`, heightCm !== null && outletHeightText(heightCm)]))
}

const openFurnishings: Partial<Record<Furnishing['state'], { label: string; paper: string }>> = {
  idea: { label: '軟裝還沒找款式', paper: '還沒選' },
  unasked: { label: '軟裝還沒請業主選', paper: '還沒選' },
  choosing: { label: '軟裝等業主選', paper: '等確認' },
  again: { label: '軟裝要再找款式', paper: '另找款式' },
}

function furnishingsOf(items: Furnishing[], words: Words): Omit<BookBlock, 'part' | 'name'> {
  const swatches: BookSwatch[] = []
  const lines: BookLine[] = []
  for (const { state, name, quantity = 1, photoId, spec, size, clientBuys } of items.filter((item) => !openFurnishings[item.state])) {
    const title = `${words(name)}${quantity > 1 ? ` ×${quantity}` : ''}`
    const detail = joined([words(spec), size && words(size), state === 'kept' ? '沿用舊的' : clientBuys && '自備'])
    if (photoId) {
      swatches.push({ photoId, place: '', title, spec: detail })
    } else {
      lines.push(line(title, detail))
    }
  }
  return { swatches, lines }
}

function sizesOf({ items }: SpaceSheet, furnishings: Furnishing[], words: Words): BookLine[] {
  const listed = ({ id, name }: SpaceSheet['items'][number]) => furnishings.some((furnishing) => furnishing.itemId === id || name.endsWith(furnishing.name))
  return items
    .filter((item) => item.needsSize && item.size.gaps.length === 0 && !listed(item))
    .map((item) => line(`${words(item.name)}${item.quantity > 1 ? ` ×${item.quantity}` : ''}`, words(item.specNote), words(specText(item.size))))
}

const onlyRoom = (rooms: Measurement[]) => (rooms.length === 1 && rooms[0].lengthCm > 0 && rooms[0].widthCm > 0 ? { lengthCm: rooms[0].lengthCm, widthCm: rooms[0].widthCm } : null)

function roomOf(view: SpaceView, furnishings: Furnishing[], words: Words): BookRoom {
  const { sheet } = view
  const contents: Record<Exclude<HandbookPart, 'photos'>, Omit<BookBlock, 'part' | 'name'>> = {
    materials: materialsOf(view, words),
    cabinets: { swatches: [], lines: sheet.cabinets.filter((cabinet) => !cabinetUndecided(cabinet)).map((cabinet) => cabinetLine(cabinet, words)) },
    lights: { swatches: [], lines: sheet.lights.filter((light) => !lightUndecided(light)).map((light) => lightLine(light, words)) },
    doors: { swatches: [], lines: sheet.doors.filter((door) => !doorUndecided(door)).map((door) => doorLine(door, words)) },
    aircons: { swatches: [], lines: sheet.aircons.filter((aircon) => !airconUndecided(aircon)).map((aircon) => airconLine(aircon, words)) },
    outlets: { swatches: [], lines: sheet.outlets.filter((outlet) => !outletUndecided(outlet)).map((outlet) => outletLine(outlet, words)) },
    furnishings: furnishingsOf(furnishings, words),
    sizes: { swatches: [], lines: sizesOf(sheet, furnishings, words) },
  }
  return {
    key: roomKey(sheet),
    name: sheet.kind === 'unplaced' ? otherItems : words(sheet.name) || sheet.name,
    facts: pingAndHeight(sheet.rooms),
    size: onlyRoom(sheet.rooms),
    photos: photosOf(sheet, words),
    colors: colorsOf(sheet),
    blocks: handbookParts.flatMap(({ part, name }) => (part === 'photos' ? [] : [{ part, name, ...contents[part] }])).filter(({ swatches, lines }) => swatches.length + lines.length > 0),
  }
}

const paperGaps: Record<string, string> = {
  unchosen: '還沒選',
  waiting: '等確認',
  rejected: '另找款式',
  unsigned: '等確認',
  cabinet: '尺寸還沒定',
  'cabinet-asked': '想加做，整理中',
  outlet: '高度還沒定',
  'outlet-asked': '想加裝，整理中',
  light: '長度還沒定',
  'light-asked': '想加裝，整理中',
  'light-spec': '瓦數或色溫還沒定',
  door: '尺寸還沒定',
  'door-swing': '開向還沒定',
  'door-fitting': '材質或鎖還沒定',
  'door-asked': '想加做，整理中',
  aircon: '規格還沒定完',
  'aircon-asked': '想加做，整理中',
  item: '尺寸還沒定',
}

function openInRoom(caseId: number, view: SpaceView, furnishings: Furnishing[]): BookOpenItem[] {
  const gaps = view.gaps.map(({ key, label, names, to }) => ({ key, title: names.join('、'), label, paper: paperGaps[key] ?? '', to: fromSpace(to, view.sheet.name) }))
  const byState = Object.entries(openFurnishings).flatMap(([state, { label, paper }]) => {
    const names = furnishings.filter((item) => item.state === state).map(({ name }) => name)
    return names.length > 0 ? [{ key: `furnishing-${state}`, title: names.join('、'), label, paper, to: furnishingsPath(caseId) }] : []
  })
  return [...gaps, ...byState]
}

const inRooms: ReadonlySet<OpenFinalItem['kind']> = new Set(['selections', 'selection_options', 'selection_price', 'sizes'])
const moneyOrTalk: ReadonlySet<OpenFinalItem['kind']> = new Set(['quote', 'change_order', 'needs', 'needs_review'])

function openInCase(caseId: number, open: OpenFinalItem[], audience: HandbookAudience): BookOpenItem[] {
  return open
    .filter(({ kind, leftOpen }) => !inRooms.has(kind) && !leftOpen)
    .map((gap) => {
      const names = (gap.names ?? []).join('、')
      const waiting = gap.sent && !gap.asked && !gap.edited
      return {
        key: `${gap.kind}-${gap.id ?? ''}`,
        title: gap.kind === 'change_order' ? `變更單 ${names}` : names || finalKindNames[gapKind(gap)],
        label: gap.kind === 'sizes_changed' ? '業主改了尺寸' : gap.kind.endsWith('_review') ? '業主寫的還沒看' : waiting ? '等業主確認' : '還沒傳給業主確認',
        paper: audience === 'crew' && moneyOrTalk.has(gap.kind) ? '' : waiting ? '等確認' : '整理中',
        to: gapScreen(caseId, gap, 'design'),
      }
    })
}

function withoutRoomSurfaces(sheet: SpaceSheet, sheets: SpaceSheet[]): SpaceSheet {
  const onSurfaces = new Set(sheets.filter(({ kind }) => kind === 'room').flatMap(({ surfaces }) => surfaces.map(({ selectionId }) => selectionId)))
  return sheet.kind === 'whole' ? { ...sheet, choices: sheet.choices.filter((id) => !onSurfaces.has(id)) } : sheet
}

function blankSheet(name: string): SpaceSheet {
  return { name, kind: name ? 'room' : 'unplaced', names: [name], rooms: [], boards: [], needs: [], surfaces: [], choices: [], cabinets: [], outlets: [], lights: [], doors: [], aircons: [], items: [], quoteLines: [], subtotal: 0, punches: [], spots: [], sitePhotos: [] }
}

type Furnished = { sheet: SpaceSheet; furnishings: Furnishing[] }

function furnished(sheets: SpaceSheet[], rooms: CaseFurnishings['rooms']): Furnished[] {
  const isFor = (sheet: SpaceSheet, name: string) => (name ? sheet.name === name || sheet.names.includes(name) : sheet.kind === 'unplaced')
  const known = sheets.map((sheet) => ({ sheet, furnishings: rooms.filter(({ name }) => isFor(sheet, name)).flatMap(({ items }) => items) }))
  const added = rooms.filter(({ name }) => !sheets.some((sheet) => isFor(sheet, name))).map(({ name, items }) => ({ sheet: blankSheet(name), furnishings: items }))
  const order = ({ sheet: { kind } }: Furnished) => ['room', 'whole', 'unplaced'].indexOf(kind)
  return [...known, ...added].toSorted((a, b) => order(a) - order(b))
}

function withoutFurnishings({ sheet, furnishings }: Furnished, { choices }: SpacesAround): SpaceSheet {
  const isListed = (id: number) => {
    const choice = choices.find((one) => one.id === id)
    return furnishings.some(({ selectionId, space, name }) => selectionId === id || (selectionId && choice?.location === space && choice.item === name))
  }
  return { ...sheet, choices: sheet.choices.filter((id) => !isListed(id)) }
}

export function buildBook({ caseId, spaces, furnishings, final }: BookSources, audience: HandbookAudience): Book {
  const words = wordsFor(audience, spaces.clientName)
  const around = spacesAround(spaces)
  const rooms = furnished(spaces.spaces.map((sheet) => withoutRoomSurfaces(sheet, spaces.spaces)), furnishings.rooms).map((room) => ({ ...room, view: viewSpace(caseId, around, withoutFurnishings(room, around)) }))
  const open = [
    ...rooms.map(({ view, furnishings: items }) => ({ room: roomKey(view.sheet), name: view.sheet.kind === 'unplaced' ? otherItems : view.sheet.name, items: openInRoom(caseId, view, items) })),
    { room: '', name: '整案', items: openInCase(caseId, final.open, audience) },
  ]
  return {
    rooms: rooms.map(({ view, furnishings: items }) => roomOf(view, items, words)).filter(({ photos, blocks }) => photos.length + blocks.length > 0),
    open: open.filter(({ items }) => items.length > 0),
  }
}

export function chosenRooms(rooms: BookRoom[], { hiddenParts, hiddenRooms }: HandbookChoices): BookRoom[] {
  const isShown = (part: HandbookPart) => !hiddenParts.includes(part)
  return rooms
    .filter(({ key }) => !hiddenRooms.includes(key))
    .map((room) => ({ ...room, photos: isShown('photos') ? room.photos : [], colors: isShown('photos') ? room.colors : [], blocks: room.blocks.filter(({ part }) => isShown(part)) }))
    .filter(({ photos, blocks }) => photos.length + blocks.length > 0)
}

export function openOnPaper(open: BookOpenGroup[], { hiddenRooms }: HandbookChoices, words: Words): BookOpenGroup[] {
  return open
    .filter(({ room }) => !hiddenRooms.includes(room))
    .map((group) => ({ ...group, name: words(group.name), items: group.items.filter(({ paper }) => paper).map((item) => ({ ...item, title: words(item.title) })) }))
    .filter(({ items }) => items.length > 0)
}

export const openCount = (open: BookOpenGroup[]) => open.reduce((sum, { items }) => sum + items.length, 0)

export function partsIn(rooms: BookRoom[]): HandbookPart[] {
  return handbookParts.map(({ part }) => part).filter((part) => rooms.some(({ photos, blocks }) => (part === 'photos' ? photos.length > 0 : blocks.some((block) => block.part === part))))
}

export function blockCount({ swatches, lines }: BookBlock): number {
  return swatches.length + lines.length
}

export function contentKey(rooms: BookRoom[], needs: BookNeedGroup[] = []): string {
  let [low, high] = [0x811c9dc5, 0x41c6ce57]
  for (const letter of JSON.stringify(rooms) + (needs.length > 0 ? JSON.stringify(needs) : '')) {
    const code = letter.codePointAt(0) ?? 0
    low = Math.imul(low ^ code, 0x01000193)
    high = Math.imul(high ^ code, 0x5bd1e995)
  }
  return [low, high].map((half) => (half >>> 0).toString(16).padStart(8, '0')).join('')
}

export function toggled<T>(hidden: T[], one: T): T[] {
  return hidden.includes(one) ? hidden.filter((other) => other !== one) : [...hidden, one]
}
