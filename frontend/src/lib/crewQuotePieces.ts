const digit = /[\d０-９]/
const comma = /[,，]/
const separator = /[,，、；;。]/
const chineseNumber = /^[一二三四五六七八九十]{1,3}$/
const shortNumber = /^[(（]?[\d０-９]{1,2}$/

export type Piece = {
  text: string
  alone: boolean
  excludes: boolean
  named: boolean
  priced: boolean
  counted: boolean
  settled: boolean
  describes: boolean
  subtotal: 'weak' | 'strong' | ''
  amount: number | null
  product: number | null
}

export type PieceGroup = { text: string; parts: string[]; unclear: boolean }

const isDigit = (char: string | undefined) => char !== undefined && digit.test(char)

function digitsBefore(text: string, at: number, most: number): number {
  let count = 0
  while (count < most && isDigit(text[at - 1 - count])) {
    count += 1
  }
  return count
}

function digitsAfter(text: string, at: number, most: number): number {
  let count = 0
  while (count < most && isDigit(text[at + 1 + count])) {
    count += 1
  }
  return count
}

function insideNumber(text: string, at: number): boolean {
  const before = digitsBefore(text, at, 4)
  if (before === 0 || !isDigit(text[at + 1])) {
    return false
  }
  if (comma.test(text[at])) {
    return before <= 3 && digitsAfter(text, at, 4) === 3
  }
  return text[at] === '。' || (before <= 2 && !comma.test(text[at - before - 1] ?? ''))
}

export function splitPieces(text: string): string[] {
  const lastClose = Math.max(text.lastIndexOf(')'), text.lastIndexOf('）'))
  const pieces: string[] = []
  let depth = 0
  let start = 0
  for (let at = 0; at < text.length; at += 1) {
    const char = text[at]
    if ((char === '(' || char === '（') && at < lastClose) {
      depth += 1
    } else if (char === ')' || char === '）') {
      depth = Math.max(0, depth - 1)
    } else if (depth === 0 && separator.test(char) && !insideNumber(text, at)) {
      const isNumbering = char === '、' && at - start <= 4 && (shortNumber.test(text.slice(start, at).trim()) || chineseNumber.test(text.slice(start, at).trim()))
      if (!isNumbering) {
        pieces.push(text.slice(start, at))
        start = at + 1
      }
    }
  }
  return [...pieces, text.slice(start)].map((piece) => piece.trim()).filter(Boolean)
}

type Group = { texts: string[]; names: string[]; priced: boolean; counted: boolean; settled: boolean; unclear: boolean; product: number | null }

const finished = ({ priced, settled }: Group) => priced || settled

function begin(piece: Piece): Group {
  const { text, named, priced, counted, settled, product } = piece
  return { texts: [text], names: [named ? text : ''], priced, counted, settled, unclear: false, product }
}

function join(group: Group, piece: Piece) {
  if (piece.named && !piece.describes) {
    group.names.push(piece.text)
  } else {
    group.names[group.names.length - 1] = `${group.names[group.names.length - 1]} ${piece.text}`.trim()
  }
  group.texts.push(`${piece.named && !piece.describes ? '、' : ' '}${piece.text}`)
  group.priced ||= piece.priced
  group.counted ||= piece.counted
  group.settled ||= piece.settled
  group.product ??= piece.product
}

function belongsToOne(piece: Piece, open: Group | null, groups: Group[], moreItems: boolean): boolean {
  if (!open || piece.subtotal !== 'weak') {
    return false
  }
  return groups.length === 1 || moreItems || (open.product !== null && open.product === piece.amount) || (!open.priced && groups.some(({ priced }) => priced))
}

const addsToExclusion = ({ alone, named, priced, counted, settled }: Piece) => !alone && named && !priced && !counted && !settled

export function groupPieces(pieces: Piece[]): PieceGroup[] {
  const lines: (Group | Piece)[] = []
  const groups: Group[] = []
  const lastItem = pieces.findLastIndex(({ alone, named }) => !alone && named)
  let open = null as Group | null
  let excluded = null as Piece | null
  const start = (piece: Piece) => {
    open = begin(piece)
    groups.push(open)
    lines.push(open)
  }
  for (const [at, piece] of pieces.entries()) {
    const current: Group | null = open
    const waiting = current !== null && !finished(current)
    if (piece.excludes && !(waiting && piece.priced)) {
      excluded = { ...piece, alone: true }
      lines.push(excluded)
      continue
    }
    if (excluded && !waiting && addsToExclusion(piece)) {
      excluded.text += `、${piece.text}`
      continue
    }
    excluded = null
    if (current && piece.alone && belongsToOne(piece, current, groups, at < lastItem)) {
      join(current, { ...piece, named: false, priced: true })
    } else if (piece.alone) {
      lines.push(piece)
    } else if (!current || (piece.named && !piece.describes && finished(current))) {
      start(piece)
    } else if (piece.named && !piece.describes && current.counted && (piece.settled || !piece.priced)) {
      if (piece.settled || piece.counted) {
        start(piece)
      } else {
        join(current, piece)
      }
    } else {
      current.unclear ||= piece.named && !piece.describes && current.counted && piece.priced
      join(current, piece)
    }
  }
  return lines.map((line) => ('alone' in line ? { text: line.text, parts: [], unclear: false } : { text: line.texts.join(''), parts: line.names, unclear: line.unclear }))
}
