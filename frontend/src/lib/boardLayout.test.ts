import { describe, expect, it } from 'vitest'
import { type BoardContent, type BoardFormat, type BoardLayout, type BoardStyle, type Box, boardSizes, boxOf, coverCrop, layOutBoard, type Mark, pieceAt } from './boardLayout.ts'

const measure = (text: string, size: number) => [...text].reduce((width, letter) => width + (/[\u0020-\u007e]/.test(letter) ? size * 0.56 : size), 0)

const formats: BoardFormat[] = ['tall', 'wide']
const styles: BoardStyle[] = ['spread', 'joined', 'stacked']

function content(count: number, given: Partial<BoardContent> = {}): BoardContent {
  const piece = (index: number) => ({ key: `piece-${index}`, title: '胡桃木超耐磨地板', spec: '霧面 寬版 1200×195 mm 自然拼', place: '客餐廳' })
  return {
    title: '方案 A 沉靜的木與石',
    studio: { name: '光合室內設計' },
    lead: { key: 'lead', title: '', spec: '', place: '' },
    pieces: Array.from({ length: count - 1 }, (_, index) => piece(index)),
    colors: ['#e6dfd2', '#8d9d8f', '#6b4a35'].map((hex) => ({ key: hex, name: '霧灰綠', hex })),
    ...given,
  }
}

type Photo = Extract<Mark, { kind: 'photo' }>

const photos = ({ marks }: BoardLayout) => marks.filter((mark): mark is Photo => mark.kind === 'photo')
const area = ({ width, height }: Box) => width * height
const covered = (a: Box, b: Box) => Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y))

function textBoxes({ marks }: BoardLayout): Box[] {
  return marks.flatMap((mark) => {
    if (mark.kind !== 'text') {
      return []
    }
    const width = Math.max(...mark.lines.map((line) => measure(line, mark.size)))
    return [{ x: mark.align === 'right' ? mark.x - width : mark.x, y: mark.y, width, height: mark.lines.length * mark.size * 1.25 }]
  })
}

const cases = formats.flatMap((format) => styles.flatMap((style) => Array.from({ length: 12 }, (_, index) => [format, style, index + 1] as const)))

describe('layOutBoard', () => {
  it.each(cases)('places every piece inside the page: %s %s with %i', (format, style, count) => {
    const layout = layOutBoard(format, style, content(count), measure)
    const { width, height } = boardSizes[format]
    expect(photos(layout).map(({ key }) => key).sort()).toEqual(['lead', ...Array.from({ length: count - 1 }, (_, index) => `piece-${index}`)].sort())
    for (const { x, y, width: across, height: down } of [...layout.marks.flatMap((mark) => (mark.kind === 'text' ? [] : [mark.box])), ...textBoxes(layout)]) {
      expect(x).toBeGreaterThanOrEqual(-1)
      expect(y).toBeGreaterThanOrEqual(-1)
      expect(x + across).toBeLessThanOrEqual(width + 1)
      expect(y + down).toBeLessThanOrEqual(height + 1)
      expect(across).toBeGreaterThan(0)
      expect(down).toBeGreaterThan(0)
    }
  })

  it.each(cases)('leaves most of every sample in view: %s %s with %i', (format, style, count) => {
    const samples = photos(layOutBoard(format, style, content(count), measure)).filter(({ key }) => key !== 'lead')
    samples.forEach(({ box }, index) => {
      const hidden = samples.slice(index + 1).reduce((total, other) => total + covered(box, other.box), 0)
      expect(hidden / area(box)).toBeLessThan(0.45)
      expect(Math.min(box.width, box.height)).toBeGreaterThan(90)
    })
  })

  it.each(cases)('never prints a caption over another: %s %s with %i', (format, style, count) => {
    const boxes = textBoxes(layOutBoard(format, style, content(count), measure))
    boxes.forEach((box, index) => boxes.slice(index + 1).forEach((other) => expect(covered(box, other)).toBeLessThan(40)))
  })

  it('makes a composition, not equal squares: the lead photo is the largest and samples differ in size', () => {
    for (const format of formats) {
      for (const style of ['spread', 'joined'] as const) {
        const [lead, ...samples] = photos(layOutBoard(format, style, content(6), measure))
        expect(samples.every(({ box }) => area(box) < area(lead.box))).toBe(true)
        expect(new Set(samples.map(({ box }) => Math.round(box.width))).size).toBeGreaterThan(1)
      }
    }
  })

  it('lets samples overlap the lead photo when they are spread out', () => {
    for (const format of formats) {
      const [lead, ...samples] = photos(layOutBoard(format, 'spread', content(6), measure))
      expect(samples.some(({ box }) => covered(lead.box, box) > 0)).toBe(true)
    }
  })

  it('joins pieces without a gap when they adjoin', () => {
    const layout = layOutBoard('tall', 'joined', content(7), measure)
    const covers = layout.marks.reduce((total, mark) => total + (mark.kind === 'photo' || mark.kind === 'color' ? area(mark.box) : 0), 0)
    const [title] = layout.marks.filter((mark) => mark.kind === 'text' && mark.lines[0].startsWith('方案'))
    expect(title).toBeDefined()
    expect(covers / layout.width).toBeCloseTo(layout.height - 92 * 1.9, 0)
  })

  it('works with colours alone and with no title or studio', () => {
    for (const format of formats) {
      for (const style of styles) {
        const layout = layOutBoard(format, style, content(1, { lead: undefined, title: '', studio: null }), measure)
        expect(layout.marks.filter(({ kind }) => kind === 'color')).toHaveLength(3)
        expect(photos(layout)).toHaveLength(0)
      }
    }
  })

  it('names a lead that is a material and keeps the logo in proportion', () => {
    const lead = { key: 'lead', title: '水磨石', spec: '暖白 600×600 mm', place: '' }
    const layout = layOutBoard('tall', 'spread', content(3, { lead, studio: { name: '光合', logo: { width: 900, height: 300 } } }), measure)
    expect(layout.marks.some((mark) => mark.kind === 'text' && mark.lines[0] === '水磨石')).toBe(true)
    const logo = layout.marks.find((mark) => mark.kind === 'logo')
    expect(logo && 'box' in logo ? logo.box.width / logo.box.height : 0).toBeCloseTo(3)
    expect(layout.marks.some((mark) => mark.kind === 'text' && mark.lines[0] === '光合')).toBe(false)
  })
})

describe('touching the board', () => {
  it('finds the piece on top at a point', () => {
    const layout = layOutBoard('tall', 'spread', content(4), measure)
    const box = boxOf(layout, 'piece-0') as Box
    expect(pieceAt(layout, (box.x + box.width / 2) / layout.width, (box.y + 4) / layout.height)).toBe('piece-0')
    expect(pieceAt(layout, 0.01, 0.01)).toBe('lead')
    expect(pieceAt(layout, 0.5, 0.995)).toBeNull()
    expect(boxOf(layout, 'gone')).toBeNull()
  })
})

describe('coverCrop', () => {
  it('fills the box from the middle of the photo without stretching it', () => {
    expect(coverCrop({ width: 2000, height: 1000 }, { width: 100, height: 100 })).toEqual({ sx: 500, sy: 0, sw: 1000, sh: 1000 })
    expect(coverCrop({ width: 900, height: 1200 }, { width: 300, height: 200 })).toEqual({ sx: 0, sy: 300, sw: 900, sh: 600 })
  })
})
