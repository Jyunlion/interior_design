import { textOn } from './colorMath.ts'
import { type MeasureText, wrapText } from './boardText.ts'

export type BoardFormat = 'tall' | 'wide'

export type BoardStyle = 'spread' | 'joined' | 'stacked'

export type Box = { x: number; y: number; width: number; height: number }

export type BoardPiece = { key: string; title: string; spec: string; place: string }

export type BoardColor = { key: string; name: string; hex: string }

export type BoardStudio = { name: string; logo?: { width: number; height: number } }

export type BoardContent = { title: string; studio: BoardStudio | null; lead?: BoardPiece; pieces: BoardPiece[]; colors: BoardColor[] }

export type TextMark = { kind: 'text'; x: number; y: number; lines: string[]; size: number; bold: boolean; color: string; align: 'left' | 'right' }

export type Mark =
  | { kind: 'photo'; key: string; box: Box; lifted: boolean }
  | { kind: 'color'; key: string; box: Box; hex: string }
  | { kind: 'fill'; box: Box; hex: string }
  | { kind: 'logo'; box: Box }
  | TextMark

export type BoardLayout = { width: number; height: number; ground: string; marks: Mark[] }

export const boardSizes: Record<BoardFormat, { width: number; height: number }> = {
  tall: { width: 1920, height: 2400 },
  wide: { width: 2400, height: 1697 },
}

export const mostPieces = 12
export const mostColors = 6

const ink = '#1c2b2d'
const muted = '#56645f'
const ground = '#f4f5f4'
const white = '#ffffff'
const ruleColor = '#aab4af'
const lineHeight = 1.32

type Type = { title: number; name: number; spec: number; margin: number }

const types: Record<BoardFormat, Type> = {
  tall: { title: 92, name: 44, spec: 36, margin: 84 },
  wide: { title: 72, name: 32, spec: 27, margin: 72 },
}

type Frame = { width: number; height: number; type: Type; measure: MeasureText }

type Caption = { height: number; at: (x: number, y: number) => TextMark[] }

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0)
}

function clamp(value: number, least: number, most: number): number {
  return Math.min(most, Math.max(least, value))
}

function shares(total: number, weights: number[]): number[] {
  const all = sum(weights)
  return weights.map((weight) => (total * weight) / all)
}

function captionFor({ title, spec, place }: BoardPiece, width: number, { type, measure }: Frame, { scale = 1, oneLineEach = false } = {}): Caption {
  const rows = [
    { text: title, size: type.name * scale, bold: true, color: ink, most: oneLineEach ? 1 : 2 },
    { text: spec, size: type.spec * scale, bold: false, color: ink, most: oneLineEach ? 1 : 2 },
    { text: place, size: type.spec * scale, bold: false, color: muted, most: 1 },
  ].filter(({ text }) => text !== '')
  const blocks = rows.map(({ text, size, bold, color, most }) => ({ size, bold, color, lines: wrapText(text, width, most, size, bold, measure) }))
  return {
    height: sum(blocks.map(({ lines, size }) => lines.length * size * lineHeight)),
    at: (x, y) => {
      let top = y
      return blocks.map((block): TextMark => {
        const mark: TextMark = { kind: 'text', x, y: top, align: 'left', ...block }
        top += block.lines.length * block.size * lineHeight
        return mark
      })
    },
  }
}

function heading({ title, studio }: BoardContent, { x, y, width, height }: Box, { type, measure }: Frame): Mark[] {
  const marks: Mark[] = []
  let room = width
  if (studio?.logo) {
    const { width: logoWidth, height: logoHeight } = studio.logo
    const scale = Math.min((type.title * 3.4) / logoWidth, (type.title * 1.05) / logoHeight)
    const box = { width: logoWidth * scale, height: logoHeight * scale }
    marks.push({ kind: 'logo', box: { x: x + width - box.width, y: y + (height - box.height) / 2, ...box } })
    room -= box.width + type.margin
  } else if (studio?.name) {
    const size = type.name * 0.92
    const lines = wrapText(studio.name, width * 0.4, 2, size, false, measure)
    marks.push({ kind: 'text', x: x + width, y: y + (height - lines.length * size * lineHeight) / 2, lines, size, bold: false, color: ink, align: 'right' })
    room -= Math.max(...lines.map((line) => measure(line, size, false))) + type.margin
  }
  if (title) {
    const natural = measure(title, type.title, true)
    const size = clamp((type.title * room) / natural, type.title * 0.62, type.title)
    const lines = wrapText(title, room, 2, size, true, measure)
    marks.push({ kind: 'text', x, y: y + (height - lines.length * size * lineHeight) / 2, lines, size, bold: true, color: ink, align: 'left' })
  }
  return marks
}

function headingHeight({ title, studio }: BoardContent, { type }: Frame): number {
  return title || studio?.name || studio?.logo ? type.title * 1.9 : 0
}

function colorName({ name, hex }: BoardColor, box: Box, atTop: boolean, { type, measure }: Frame): TextMark[] {
  const size = Math.min(type.spec, box.height * 0.32)
  const pad = size * 0.55
  const lines = name ? wrapText(name, box.width - pad * 2, box.height > size * 4 ? 2 : 1, size, false, measure) : []
  return lines.length === 0 ? [] : [{ kind: 'text', x: box.x + pad, y: atTop ? box.y + pad * 0.6 : box.y + box.height - pad * 0.8 - lines.length * size * lineHeight, lines, size, bold: false, color: textOn(hex) === '#fff' ? white : ink, align: 'left' }]
}

const bandRhythm = [1.7, 1, 1.25, 0.8, 1.1, 0.9]

function bands(colors: BoardColor[], box: Box, direction: 'across' | 'down', frame: Frame, covered = 0): Mark[] {
  const lengths = shares((direction === 'across' ? box.width : box.height) - covered, colors.map((_, index) => bandRhythm[index % bandRhythm.length]))
  lengths[lengths.length - 1] += covered
  let from = 0
  return colors.flatMap((color, index): Mark[] => {
    const band = direction === 'across' ? { ...box, x: box.x + from, width: lengths[index] } : { ...box, y: box.y + from, height: lengths[index] }
    from += lengths[index]
    return [{ kind: 'color', key: color.key, box: band, hex: color.hex }, ...colorName(color, band, direction === 'down', frame)]
  })
}

function tag(piece: BoardPiece, corner: { x: number; bottom: number; width: number }, frame: Frame, options?: { scale?: number; oneLineEach?: boolean }): Mark[] {
  if (!piece.title && !piece.spec && !piece.place) {
    return []
  }
  const pad = frame.type.spec * 0.5 * (options?.scale ?? 1)
  const caption = captionFor(piece, corner.width - pad * 2, frame, options)
  const text = caption.at(corner.x + pad, corner.bottom - caption.height - pad * 0.8)
  const widest = Math.max(...text.flatMap(({ lines, size, bold }) => lines.map((line) => frame.measure(line, size, bold))))
  const height = caption.height + pad * 1.6
  return [{ kind: 'fill', box: { x: corner.x, y: corner.bottom - height, width: Math.min(corner.width, widest + pad * 2), height }, hex: white }, ...text]
}

function leadMarks({ lead, colors }: BoardContent, box: Box, frame: Frame): Mark[] {
  if (!lead) {
    return bands(colors, box, 'across', frame)
  }
  const named = lead.title !== '' || lead.spec !== ''
  const caption = named ? captionFor(lead, box.width * 0.5, frame) : null
  const pad = frame.type.spec * 0.5
  return [{ kind: 'photo', key: lead.key, box, lifted: false }, ...(caption ? tag(lead, { x: box.x, bottom: box.y + caption.height + pad * 1.6, width: box.width * 0.5 + pad * 2 }, frame) : [])]
}

type Column = { pieces: BoardPiece[]; x: number; width: number }

const stackRhythms: Record<number, number[]> = { 1: [1], 2: [1.35, 1], 3: [1, 1.45, 0.9], 4: [1.2, 0.85, 1.3, 0.9] }

function columnsOf(pieces: BoardPiece[], counts: number[], weights: number[], box: Pick<Box, 'x' | 'width'>, gap: number): Column[] {
  const widths = shares(box.width - gap * (counts.length - 1), weights)
  let from = 0
  let x = box.x
  return counts.map((count, index) => {
    const column = { pieces: pieces.slice(from, from + count), x, width: widths[index] }
    from += count
    x += widths[index] + gap
    return column
  })
}

type FilledColumn = Column & { captions: Caption[]; taken: number; inset: number }

const captionScale = (width: number, { type }: Frame) => clamp(width / (type.name * 11), 0.86, 1)

function withCaptions(columns: Column[], gap: number, frame: Frame, textFrom = 0): FilledColumn[] {
  const captionGap = frame.type.spec * 0.35
  return columns.map((column) => {
    const inset = Math.max(0, textFrom - column.x)
    const captions = column.pieces.map((piece) => captionFor(piece, column.width - inset, frame, { scale: captionScale(column.width, frame) }))
    return { ...column, inset, captions, taken: sum(captions.map(({ height }) => (height > 0 ? height + captionGap : 0))) + gap * (column.pieces.length - 1) }
  })
}

function filled({ pieces, x, width, captions, taken, inset }: FilledColumn, top: number, bottom: number, gap: number, tallest: number, frame: Frame): Mark[] {
  const captionGap = frame.type.spec * 0.35
  const heights = shares(Math.max(bottom - top - taken, 0), stackRhythms[pieces.length] ?? pieces.map(() => 1)).map((height) => Math.min(height, width * tallest))
  let y = top
  return pieces.flatMap((piece, index) => {
    const box = { x, y, width, height: heights[index] }
    const text = captions[index].at(x + inset, y + box.height + captionGap)
    y += box.height + (captions[index].height > 0 ? captions[index].height + captionGap : 0) + gap
    return [{ kind: 'photo' as const, key: piece.key, box, lifted: true }, ...text]
  })
}

type Columns = { counts: number[]; weights: number[] }

const tallSpread: Record<number, Columns> = {
  1: { counts: [1], weights: [1] },
  2: { counts: [1, 1], weights: [1.45, 1] },
  3: { counts: [1, 1, 1], weights: [1.5, 0.95, 1.15] },
  4: { counts: [1, 1, 2], weights: [1.5, 1.1, 0.95] },
  5: { counts: [1, 2, 2], weights: [1.55, 1, 0.95] },
  6: { counts: [1, 3, 2], weights: [1.5, 0.9, 1.1] },
  7: { counts: [2, 3, 2], weights: [1.35, 0.9, 1.1] },
  8: { counts: [1, 2, 3, 2], weights: [1.4, 1, 0.85, 1] },
  9: { counts: [2, 2, 3, 2], weights: [1.3, 1, 0.9, 1.05] },
  10: { counts: [2, 3, 2, 3], weights: [1.25, 0.9, 1.1, 0.9] },
  11: { counts: [2, 3, 3, 3], weights: [1.3, 0.95, 1, 0.95] },
}

const tallOverlaps = [170, 60, 120, 20]

function tallSpreadMarks(content: BoardContent, frame: Frame): Mark[] {
  const { width, height, type } = frame
  const { pieces, colors, lead } = content
  const footer = headingHeight(content, frame)
  const bottom = height - footer - (footer > 0 ? type.margin * 0.4 : type.margin)
  const gap = 34
  const bandWidth = lead && colors.length > 0 ? 300 : 0
  const headingMarks = heading(content, { x: type.margin, y: height - footer - type.margin * 0.2, width: width - type.margin * 2, height: footer }, frame)
  if (pieces.length === 0) {
    const leadHeight = footer > 0 ? height - footer - type.margin * 0.4 : height
    return [...leadMarks(content, { x: 0, y: 0, width: width - bandWidth, height: leadHeight }, frame), ...(bandWidth > 0 ? bands(colors, { x: width - bandWidth, y: 0, width: bandWidth, height: leadHeight }, 'down', frame) : []), ...headingMarks]
  }
  const { counts, weights } = tallSpread[pieces.length]
  const inner = width - type.margin * 2
  const across = pieces.length === 1 ? { x: type.margin, width: inner * 0.52 } : { x: type.margin, width: inner }
  const columns = withCaptions(columnsOf(pieces, counts, weights, across, gap), gap, frame)
  const wanted = Math.max(...columns.map((column, index) => column.taken + column.pieces.length * column.width * (column.pieces.length === 1 ? 1.12 : 0.82) - tallOverlaps[index]))
  const leadHeight = clamp(bottom - wanted, height * 0.36, height * 0.62)
  return [
    ...leadMarks(content, { x: 0, y: 0, width: width - bandWidth, height: leadHeight }, frame),
    ...(bandWidth > 0 ? bands(colors, { x: width - bandWidth, y: 0, width: bandWidth, height: leadHeight }, 'down', frame, tallOverlaps[columns.length - 1]) : []),
    ...columns.flatMap((column, index) => filled(column, leadHeight - tallOverlaps[index], bottom, gap, 1.6, frame)),
    ...headingMarks,
  ]
}

const wideSpread: Record<number, Columns & { lead: number }> = {
  1: { counts: [1], weights: [1], lead: 0.62 },
  2: { counts: [1, 1], weights: [1.3, 1], lead: 0.46 },
  3: { counts: [1, 2], weights: [1.4, 1], lead: 0.48 },
  4: { counts: [2, 2], weights: [1.3, 1], lead: 0.48 },
  5: { counts: [2, 3], weights: [1.35, 1], lead: 0.48 },
  6: { counts: [2, 2, 2], weights: [1.3, 0.95, 1.1], lead: 0.4 },
  7: { counts: [2, 3, 2], weights: [1.35, 0.9, 1.1], lead: 0.4 },
  8: { counts: [2, 3, 3], weights: [1.35, 1, 0.95], lead: 0.4 },
  9: { counts: [2, 3, 2, 2], weights: [1.3, 0.9, 1.1, 0.95], lead: 0.34 },
  10: { counts: [2, 3, 2, 3], weights: [1.3, 0.95, 1.1, 0.9], lead: 0.34 },
  11: { counts: [2, 3, 3, 3], weights: [1.3, 0.95, 1, 0.95], lead: 0.34 },
}

const wideDrops = [0, 110, 40, 150]
const wideOverlap = 110

function wideSpreadMarks(content: BoardContent, frame: Frame): Mark[] {
  const { width, height, type } = frame
  const { pieces, colors, lead } = content
  const gap = 28
  const top = headingHeight(content, frame)
  const plan = pieces.length > 0 ? wideSpread[pieces.length] : { counts: [], weights: [], lead: 1 }
  const leadWidth = width * plan.lead
  const leadTop = pieces.length === 0 ? top : 0
  const bandHeight = lead && colors.length > 0 ? 170 : 0
  const leadBox = { x: 0, y: leadTop, width: leadWidth, height: height - bandHeight - leadTop }
  const right = leadWidth + 24
  const headingX = pieces.length === 0 ? type.margin : right
  const columns = withCaptions(columnsOf(pieces, plan.counts, plan.weights, { x: leadWidth - wideOverlap, width: width - type.margin - leadWidth + wideOverlap }, gap), gap, frame, right)
  return [
    ...leadMarks(content, leadBox, frame),
    ...(bandHeight > 0 ? bands(colors, { x: 0, y: height - bandHeight, width: leadWidth, height: bandHeight }, 'across', frame) : []),
    ...columns.flatMap((column, index) => filled(column, Math.max(top + type.margin * 0.5, type.margin) + wideDrops[index], height - type.margin * 0.7, gap, 1.9, frame)),
    ...heading(content, { x: headingX, y: pieces.length === 0 ? 0 : type.margin * 0.35, width: width - headingX - type.margin, height: top }, frame),
  ]
}

const tileRhythms: Record<number, number[]> = { 1: [1], 2: [1.55, 1], 3: [1, 1.5, 0.95], 4: [1.25, 0.85, 1.4, 0.9], 5: [1.1, 0.85, 1.35, 0.8, 1] }

function tiles(pieces: BoardPiece[], counts: number[], box: Box, frame: Frame): Mark[] {
  const heights = shares(box.height, counts.length === 3 ? [1.15, 0.9, 1] : counts.length === 2 ? [1.12, 1] : counts.map(() => 1))
  let from = 0
  let y = box.y
  return counts.flatMap((count, row) => {
    const rhythm = tileRhythms[count]
    const widths = shares(box.width, row % 2 === 0 ? rhythm : rhythm.toReversed())
    let x = box.x
    const marks = pieces.slice(from, from + count).flatMap((piece, index): Mark[] => {
      const tile = { x, y, width: widths[index], height: heights[row] }
      x += tile.width
      return [{ kind: 'photo', key: piece.key, box: tile, lifted: false }, ...tag(piece, { x: tile.x, bottom: tile.y + tile.height, width: tile.width * 0.94 }, frame, { scale: captionScale(tile.width, frame), oneLineEach: tile.height < frame.type.name * 7 })]
    })
    from += count
    y += heights[row]
    return marks
  })
}

type Joined = { side: number[]; below: number[]; lead: number }

const tallJoined: Record<number, Joined> = {
  0: { side: [], below: [], lead: 1 },
  1: { side: [], below: [1], lead: 0.68 },
  2: { side: [], below: [2], lead: 0.62 },
  3: { side: [1], below: [2], lead: 0.6 },
  4: { side: [1, 1], below: [2], lead: 0.6 },
  5: { side: [1, 1], below: [3], lead: 0.62 },
  6: { side: [1, 1], below: [2, 2], lead: 0.5 },
  7: { side: [1, 1], below: [2, 3], lead: 0.48 },
  8: { side: [1, 1], below: [3, 3], lead: 0.48 },
  9: { side: [1, 1], below: [2, 3, 2], lead: 0.43 },
  10: { side: [1, 1], below: [3, 2, 3], lead: 0.42 },
  11: { side: [1, 1], below: [3, 3, 3], lead: 0.42 },
}

const wideJoined: Record<number, Joined> = {
  0: { side: [], below: [], lead: 1 },
  1: { side: [1], below: [], lead: 1 },
  2: { side: [1, 1], below: [], lead: 1 },
  3: { side: [1, 2], below: [], lead: 1 },
  4: { side: [1], below: [3], lead: 0.62 },
  5: { side: [1, 1], below: [3], lead: 0.64 },
  6: { side: [1, 2], below: [3], lead: 0.64 },
  7: { side: [1, 2], below: [4], lead: 0.64 },
  8: { side: [2, 2], below: [4], lead: 0.64 },
  9: { side: [2, 1, 2], below: [4], lead: 0.68 },
  10: { side: [2, 2, 2], below: [4], lead: 0.7 },
  11: { side: [2, 2, 2], below: [5], lead: 0.7 },
}

function joinedMarks(format: BoardFormat, content: BoardContent, frame: Frame): Mark[] {
  const { width, height, type } = frame
  const { pieces, colors, lead } = content
  const footer = headingHeight(content, frame)
  const { side, below, lead: share } = (format === 'tall' ? tallJoined : wideJoined)[pieces.length]
  const band = lead && colors.length > 0 ? type.name * 4 : 0
  const room = height - footer - band
  const topHeight = room * share
  const leadWidth = width * (side.length === 0 ? 1 : format === 'wide' && Math.max(...side) > 1 ? 0.56 : 0.66)
  const besides = sum(side)
  return [
    ...leadMarks(content, { x: 0, y: 0, width: leadWidth, height: topHeight }, frame),
    ...tiles(pieces.slice(0, besides), side, { x: leadWidth, y: 0, width: width - leadWidth, height: topHeight }, frame),
    ...(band > 0 ? bands(colors, { x: 0, y: topHeight, width, height: band }, 'across', frame) : []),
    ...tiles(pieces.slice(besides), below, { x: 0, y: topHeight + band, width, height: room - topHeight }, frame),
    ...heading(content, { x: type.margin, y: height - footer, width: width - type.margin * 2, height: footer }, frame),
  ]
}

const slabShifts = [0, 0.26, 0.08, 0.36, 0.04, 0.3, 0.14, 0.38, 0.06, 0.32, 0.18]
const slabLengths = [0.72, 0.6, 0.78, 0.62, 0.74, 0.58, 0.76, 0.6, 0.7, 0.64, 0.68]

function slabText({ title, spec, place }: BoardPiece, { x, y, width }: Omit<Box, 'height'>, step: number, { type: full, measure }: Frame): TextMark[] {
  const scale = clamp(step / (full.name * 1.28 + full.spec * 1.32 + full.margin * 0.24), 0.8, 1)
  const type = { ...full, name: full.name * scale, spec: full.spec * scale }
  const beside = title ? place : ''
  const placeWidth = beside ? Math.min(measure(beside, type.spec, false), width * 0.4) : 0
  const names = wrapText(title || place, width - (placeWidth > 0 ? placeWidth + type.spec * 0.6 : 0), 1, type.name, true, measure)
  const specs = wrapText(spec, width, step > type.name * 1.4 + type.spec * 2.9 ? 2 : 1, type.spec, false, measure)
  const nameHeight = type.name * 1.28
  return [
    { kind: 'text', x, y, lines: names, size: type.name, bold: true, color: ink, align: 'left' },
    ...(placeWidth > 0 ? [{ kind: 'text' as const, x: x + width, y: y + (type.name - type.spec) * 1.06, lines: wrapText(beside, placeWidth + 1, 1, type.spec, false, measure), size: type.spec, bold: false, color: muted, align: 'right' as const }] : []),
    ...(specs.length > 0 ? [{ kind: 'text' as const, x, y: y + nameHeight, lines: specs, size: type.spec, bold: false, color: ink, align: 'left' as const }] : []),
  ]
}

function slabs(pieces: BoardPiece[], box: Box, frame: Frame): Mark[] {
  const { type } = frame
  const swatches = box.width * 0.54
  const x = box.x + swatches + type.margin * 0.5
  const width = box.x + box.width - x
  const step = Math.min(box.height / (pieces.length + 0.35), box.height * 0.5)
  const laid = pieces.map((piece, index) => {
    const y = box.y + index * step
    const slab = { x: box.x + swatches * slabShifts[index], y, width: swatches * slabLengths[index], height: step * 1.35 }
    const from = slab.x + slab.width
    return { piece, slab, rule: { x: from, y, width: x + width - from, height: 2 }, text: slabText(piece, { x, y: y + Math.min(step * 0.06, type.spec * 0.4), width }, step, frame) }
  })
  return [
    ...laid.map(({ rule }): Mark => ({ kind: 'fill', box: rule, hex: ruleColor })),
    ...laid.map(({ piece, slab }): Mark => ({ kind: 'photo', key: piece.key, box: slab, lifted: true })),
    ...laid.flatMap(({ text }) => text),
  ]
}

function stackedMarks(format: BoardFormat, content: BoardContent, frame: Frame): Mark[] {
  const { width, height, type } = frame
  const { pieces, colors, lead } = content
  const headingSpace = headingHeight(content, frame)
  const band = lead && colors.length > 0 ? type.name * 3.2 : 0
  const headingAt = (box: Omit<Box, 'height'>) => heading(content, { ...box, height: headingSpace }, frame)
  if (format === 'tall') {
    const footerTop = height - headingSpace
    const leadHeight = pieces.length === 0 ? footerTop - band : height * clamp(0.55 - pieces.length * 0.022, 0.31, 0.5)
    const from = leadHeight + band + type.margin * 0.8
    return [
      ...leadMarks(content, { x: 0, y: 0, width, height: leadHeight }, frame),
      ...(band > 0 ? bands(colors, { x: 0, y: leadHeight, width, height: band }, 'across', frame) : []),
      ...slabs(pieces, { x: type.margin, y: from, width: width - type.margin * 2, height: footerTop - from - type.margin * 0.3 }, frame),
      ...headingAt({ x: type.margin, y: footerTop - type.margin * 0.1, width: width - type.margin * 2 }),
    ]
  }
  const leadWidth = pieces.length === 0 ? width : width * 0.42
  const leadTop = pieces.length === 0 ? headingSpace : 0
  const x = pieces.length === 0 ? type.margin : leadWidth + type.margin
  const from = Math.max(headingSpace, type.margin) + type.margin * 0.4
  return [
    ...leadMarks(content, { x: 0, y: leadTop, width: leadWidth, height: height - band - leadTop }, frame),
    ...(band > 0 ? bands(colors, { x: 0, y: height - band, width: leadWidth, height: band }, 'across', frame) : []),
    ...slabs(pieces, { x, y: from, width: width - x - type.margin, height: height - from - type.margin }, frame),
    ...headingAt({ x, y: type.margin * 0.2, width: width - x - type.margin }),
  ]
}

export function layOutBoard(format: BoardFormat, style: BoardStyle, content: BoardContent, measure: MeasureText): BoardLayout {
  const { width, height } = boardSizes[format]
  const frame = { width, height, type: types[format], measure }
  const shown = { ...content, pieces: content.pieces.slice(0, mostPieces - 1), colors: content.colors.slice(0, mostColors) }
  const marks = { spread: () => (format === 'tall' ? tallSpreadMarks(shown, frame) : wideSpreadMarks(shown, frame)), joined: () => joinedMarks(format, shown, frame), stacked: () => stackedMarks(format, shown, frame) }[style]()
  return { width, height, ground, marks }
}

function contains({ x, y, width, height }: Box, across: number, down: number): boolean {
  return across >= x && across <= x + width && down >= y && down <= y + height
}

export function pieceAt({ width, height, marks }: BoardLayout, across: number, down: number): string | null {
  const touched = marks.findLast((mark) => (mark.kind === 'photo' || mark.kind === 'color') && contains(mark.box, across * width, down * height))
  return touched && 'key' in touched ? touched.key : null
}

export function boxOf({ marks }: BoardLayout, key: string): Box | null {
  const found = marks.find((mark) => 'key' in mark && mark.key === key)
  return found && 'box' in found ? found.box : null
}

export type Crop = { sx: number; sy: number; sw: number; sh: number }

export function coverCrop(source: { width: number; height: number }, box: Pick<Box, 'width' | 'height'>): Crop {
  const scale = Math.max(box.width / source.width, box.height / source.height)
  const sw = Math.min(source.width, box.width / scale)
  const sh = Math.min(source.height, box.height / scale)
  return { sx: (source.width - sw) / 2, sy: (source.height - sh) / 2, sw, sh }
}
