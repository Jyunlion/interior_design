import { materialPhotoUrl } from '../api/materials.ts'
import type { CaseSpaces, Material, Proposal, ProposalColor, ProposalItem, SpaceBoard, SpaceChoice, SpaceSheet } from '../api/types.ts'
import { type BoardColor, type BoardContent, type BoardFormat, type BoardPiece, type BoardStudio, type BoardStyle, mostColors, mostPieces } from './boardLayout.ts'
import { choicesHere } from './boardPieces.ts'
import { withoutPrices } from './boardText.ts'
import { isGenericTitle } from './proposalCaptions.ts'
import { chosenOption } from './proposals.ts'
import { photoUrl } from '../api/fileUrls.ts'
import { isFields, load, store } from './deviceStore.ts'

export type SourcePiece = BoardPiece & { url: string; offered: boolean; scene: boolean; cover?: boolean }

export type SourceColor = BoardColor & { offered: boolean }

export type BoardSource = { scope: string; title: string; titles: string[]; pieces: SourcePiece[]; colors: SourceColor[] }

export type BoardChoices = {
  title: string
  format: BoardFormat
  style: BoardStyle
  studio: boolean
  lead: string
  order: string[]
  off: string[]
  known: string[]
}

export const boardStyles: { style: BoardStyle; name: string }[] = [
  { style: 'spread', name: '攤開' },
  { style: 'joined', name: '拼接' },
  { style: 'stacked', name: '疊放' },
]

export const boardFormats: { format: BoardFormat; name: string }[] = [
  { format: 'tall', name: '直式' },
  { format: 'wide', name: '橫式' },
]

export const plainTitle = '材質板'
export const longestTitle = 40
const offeredScenes = 3
const offeredFromLibrary = 6

type Piece = Pick<SourcePiece, 'title' | 'spec' | 'place' | 'offered'>

function casePiece(photoId: number, { title, spec, place, offered }: Piece): SourcePiece {
  const named = isGenericTitle(title) ? '' : withoutPrices(title)
  return { key: `photo-${photoId}`, url: photoUrl(photoId), title: named, spec: named ? withoutPrices(spec) : '', place, offered, scene: !named || !spec }
}

function coverFirst<T extends { cover?: boolean }>(photos: T[]): T[] {
  return photos.toSorted((a, b) => Number(b.cover ?? false) - Number(a.cover ?? false))
}

function itemPieces(items: ProposalItem[], place: string): SourcePiece[] {
  return coverFirst(items).map((item) => ({ ...casePiece(item.photoId, { ...item, place, offered: item.reaction !== 'dislike' }), cover: item.cover }))
}

const settled: SpaceChoice['status'][] = ['confirmed', 'unsigned']

function choicePieces(choices: SpaceChoice[], usable = true): SourcePiece[] {
  return choices
    .filter(({ photoIds, status }) => photoIds.length > 0 && status !== 'rejected')
    .map(({ photoIds, item, spec, location, status }) => ({ ...casePiece(photoIds[0], { title: item || spec, spec: item ? spec : '', place: location, offered: usable && settled.includes(status) }), scene: false }))
}

const sameThing = ({ title, spec }: BoardPiece) => `${title}/${spec}`.replace(/\s+/g, '')

function withoutRepeats(pieces: SourcePiece[]): SourcePiece[] {
  const keys = new Set<string>()
  const things = new Set<string>()
  return pieces.filter((piece) => {
    const thing = piece.title && piece.spec ? sameThing(piece) : ''
    if (keys.has(piece.key) || (thing && things.has(thing))) {
      return false
    }
    keys.add(piece.key)
    things.add(thing)
    return true
  })
}

function boardColors(colors: ProposalColor[]): SourceColor[] {
  const found = new Map(colors.map(({ name, hex }) => [hex.toLowerCase(), { key: `color-${hex.toLowerCase()}`, name: name.trim(), hex, offered: true }]))
  return [...found.values()]
}

function oneSceneEach(spaces: SourcePiece[][]): SourcePiece[] {
  const scenes = spaces.map((pieces) => pieces.filter(({ scene }) => scene))
  return [...coverFirst(scenes.flatMap(([first]) => first ?? [])), ...scenes.flatMap(([, ...others]) => others)]
}

function inOrder(scenes: SourcePiece[], samples: SourcePiece[]): SourcePiece[] {
  const kept = withoutRepeats([...scenes.slice(0, 1), ...samples, ...scenes.slice(1)])
  let shownScenes = 0
  let shown = 0
  return kept.map((piece) => {
    const offered = piece.offered && shown < mostPieces && (!piece.scene || shownScenes < offeredScenes)
    shown += Number(offered)
    shownScenes += Number(offered && piece.scene)
    return { ...piece, offered }
  })
}

const titlesOf = (...titles: (string | undefined)[]) => [...new Set(titles.map((title) => (title ?? '').trim()).filter(Boolean))]

function placeless(pieces: SourcePiece[], place: string): SourcePiece[] {
  return pieces.map((piece) => (piece.place.trim() === place ? { ...piece, place: '' } : piece))
}

function boardItems(boards: SpaceBoard[], place: string): SourcePiece[] {
  return boards.flatMap(({ items }) => itemPieces(items, place))
}

export function spaceSource(caseId: number, { caseName, choices }: Pick<CaseSpaces, 'caseName' | 'choices'>, sheet: SpaceSheet): BoardSource {
  const items = boardItems(sheet.boards, '')
  const here = choicesHere(sheet)
  const chosen = choicePieces(choices.filter(({ id }) => here.has(id)))
  return {
    scope: `case-${caseId}-space-${sheet.name}`,
    title: sheet.name,
    titles: titlesOf(sheet.name, caseName),
    pieces: placeless(inOrder(items.filter(({ scene }) => scene), [...chosen, ...items.filter(({ scene }) => !scene)]), sheet.name),
    colors: boardColors(sheet.boards.flatMap(({ colors }) => colors)),
  }
}

export function caseSource(caseId: number, { caseName, choices, spaces }: Pick<CaseSpaces, 'caseName' | 'choices' | 'spaces'>): BoardSource {
  const items = spaces.map(({ name, kind, boards }) => boardItems(boards, kind === 'unplaced' ? '' : name))
  return {
    scope: `case-${caseId}`,
    title: plainTitle,
    titles: titlesOf(plainTitle, caseName),
    pieces: inOrder(oneSceneEach(items), [...choicePieces(choices), ...items.flat().filter(({ scene }) => !scene)]),
    colors: boardColors(spaces.flatMap(({ boards }) => boards.flatMap(({ colors }) => colors))),
  }
}

export function schemeSource(proposal: Pick<Proposal, 'caseId' | 'groupId' | 'options'>, optionId: number, { caseName, choices }: Pick<CaseSpaces, 'caseName' | 'choices'>): BoardSource {
  const { options } = proposal
  const chosen = chosenOption(options)
  const option = options.find(({ id }) => id === optionId) ?? chosen ?? options[0]
  const items = (option?.sections ?? []).map((section) => itemPieces(section.items, section.name))
  const settledHere = options.length === 1 || option === chosen
  const samples = items.flat().filter(({ scene }) => !scene)
  return {
    scope: `scheme-${proposal.groupId}-${option?.name ?? ''}`,
    title: option?.name.trim() || plainTitle,
    titles: titlesOf(option?.name, plainTitle, caseName),
    pieces: inOrder(oneSceneEach(items), [...samples, ...choicePieces(choices, settledHere)]),
    colors: boardColors((option?.sections ?? []).flatMap(({ colors }) => colors)),
  }
}

export function librarySource(materials: Material[]): BoardSource {
  return {
    scope: 'library',
    title: plainTitle,
    titles: [plainTitle],
    pieces: materials
      .filter(({ photoIds }) => photoIds.length > 0)
      .map(({ photoIds, name, spec }, index) => ({ key: `material-${photoIds[0]}`, url: materialPhotoUrl(photoIds[0]), title: withoutPrices(name), spec: withoutPrices(spec), place: '', offered: index < offeredFromLibrary, scene: false })),
    colors: [],
  }
}

export function firstChoices({ title, pieces, colors }: BoardSource): BoardChoices {
  const offered = colors.filter((color, index) => color.offered && index < mostColors).map(({ key }) => key)
  const all = [...pieces, ...colors].map(({ key }) => key)
  const on = new Set([...pieces.filter((piece) => piece.offered).map(({ key }) => key), ...offered])
  return { title, format: 'tall', style: 'spread', studio: true, lead: '', order: all, off: all.filter((key) => !on.has(key)), known: all }
}

const storageKey = (scope: string) => `materialBoard:${scope}`

const areWords = (value: unknown): value is string[] => Array.isArray(value) && value.every((one) => typeof one === 'string')

export function savedChoices(source: BoardSource): BoardChoices {
  const fresh = firstChoices(source)
  const saved = load<BoardChoices>(
    storageKey(source.scope),
    (value) =>
      isFields(value) &&
      typeof value.title === 'string' &&
      typeof value.studio === 'boolean' &&
      typeof value.lead === 'string' &&
      boardFormats.some(({ format }) => format === value.format) &&
      boardStyles.some(({ style }) => style === value.style) &&
      areWords(value.order) &&
      areWords(value.off) &&
      areWords(value.known),
  )
  if (!saved) {
    return fresh
  }
  const present = new Set(fresh.order)
  const known = new Set(saved.known)
  const added = fresh.order.filter((key) => !known.has(key))
  const order = [...saved.order.filter((key) => present.has(key)), ...added]
  const merged = { ...saved, order, off: [...saved.off.filter((key) => present.has(key)), ...added.filter((key) => fresh.off.includes(key))], known: fresh.order }
  return withinLimits(source, present.has(saved.lead) ? merged : { ...merged, lead: '' })
}

export function keepChoices(scope: string, choices: BoardChoices) {
  store(storageKey(scope), choices)
}

export type ShownBoard = { lead?: SourcePiece; pieces: SourcePiece[]; colors: SourceColor[]; restPieces: SourcePiece[]; restColors: SourceColor[] }

export function shownBoard({ pieces, colors }: BoardSource, { order, off, lead }: BoardChoices): ShownBoard {
  const hidden = new Set(off)
  const place = new Map(order.map((key, index) => [key, index]))
  const sorted = <T extends { key: string }>(all: T[]) => all.toSorted((a, b) => (place.get(a.key) ?? 0) - (place.get(b.key) ?? 0))
  const isOn = ({ key }: { key: string }) => !hidden.has(key)
  const on = sorted(pieces).filter(isOn)
  const main = on.find(({ key }) => key === lead) ?? on.find(({ scene }) => scene) ?? on[0]
  return { lead: main, pieces: on.filter((piece) => piece !== main), colors: sorted(colors).filter(isOn), restPieces: sorted(pieces).filter((piece) => !isOn(piece)), restColors: sorted(colors).filter((color) => !isOn(color)) }
}

function withinLimits(source: BoardSource, choices: BoardChoices): BoardChoices {
  const { lead, pieces, colors } = shownBoard(source, choices)
  const extra = [...pieces.slice(mostPieces - (lead ? 1 : 0)), ...colors.slice(mostColors)].map(({ key }) => key)
  return extra.length > 0 ? { ...choices, off: [...choices.off, ...extra] } : choices
}

export function boardContent({ lead, pieces, colors }: ShownBoard, { title, studio }: BoardChoices, owner: BoardStudio | null): BoardContent {
  return { title: title.trim(), studio: studio ? owner : null, lead, pieces, colors }
}

export function isFull({ lead, pieces, colors }: ShownBoard, key: string): boolean {
  return key.startsWith('color-') ? colors.length >= mostColors : pieces.length + Number(Boolean(lead)) >= mostPieces
}

export function leaveOut(choices: BoardChoices, key: string): BoardChoices {
  return { ...choices, off: [...choices.off, key], lead: choices.lead === key ? '' : choices.lead }
}

export function putBack(choices: BoardChoices, key: string): BoardChoices {
  return { ...choices, off: choices.off.filter((other) => other !== key), order: [...choices.order.filter((other) => other !== key), key] }
}

function neighbours({ lead, pieces, colors }: ShownBoard, key: string): string[] {
  const row = colors.some((color) => color.key === key) ? colors : pieces.filter((piece) => piece !== lead)
  return row.map((one) => one.key)
}

export function canMove(shown: ShownBoard, key: string, by: -1 | 1): boolean {
  const row = neighbours(shown, key)
  return row.includes(key) && row[row.indexOf(key) + by] !== undefined
}

export function moved(choices: BoardChoices, shown: ShownBoard, key: string, by: -1 | 1): BoardChoices {
  const row = neighbours(shown, key)
  const other = row[row.indexOf(key) + by]
  if (!row.includes(key) || other === undefined) {
    return choices
  }
  const swapped = new Map([
    [key, other],
    [other, key],
  ])
  return { ...choices, order: choices.order.map((one) => swapped.get(one) ?? one) }
}

export function pieceWords({ title, spec, place }: BoardPiece): string {
  return [title || (place ? `${place}照片` : '照片'), spec, title ? place : ''].filter(Boolean).join('，')
}

export function boardFileName(title: string): string {
  return `${title.replace(/[\\/:*?"<>|\s]+/g, ' ').trim() || plainTitle}.jpg`
}
