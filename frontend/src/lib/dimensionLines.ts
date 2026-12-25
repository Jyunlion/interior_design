import type { DimensionLine } from '../api/types.ts'
import { lineText } from './dimensionText.ts'

export type Point = { x: number; y: number }
export type Size = { width: number; height: number }
export type Box = Size & { left: number; top: number }

export function imageBox(frame: Size, photo: Size, fit: string, position = '50% 50%'): Box {
  const across = frame.width / photo.width
  const down = frame.height / photo.height
  const scale = fit === 'cover' ? Math.max(across, down) : Math.min(across, down)
  const size = fit === 'cover' || fit === 'contain' ? { width: photo.width * scale, height: photo.height * scale } : frame
  const [x, y] = position.split(' ').map((share) => (share.endsWith('%') ? parseFloat(share) / 100 : 0.5))
  return { ...size, left: (frame.width - size.width) * x, top: (frame.height - size.height) * (y ?? 0.5) }
}

export type DrawnLine = { id: string; from: Point; to: Point; ticks: [Point, Point][]; tag: { at: Point; text: string } | null }

export const tagHeight = 22
const thumbHeight = 18
const smallFrame = 220

function textWidth(text: string, fontSize: number): number {
  return [...text].reduce((width, letter) => width + (letter.charCodeAt(0) > 255 ? fontSize : fontSize * 0.62), 0)
}

function tick(at: Point, from: Point, to: Point, reach: number): [Point, Point] {
  const length = Math.hypot(to.x - from.x, to.y - from.y) || 1
  const across = { x: (-(to.y - from.y) / length) * reach, y: ((to.x - from.x) / length) * reach }
  return [
    { x: at.x - across.x, y: at.y - across.y },
    { x: at.x + across.x, y: at.y + across.y },
  ]
}

type Tag = { at: Point; width: number; height: number }

function overlaps(a: Tag, b: Tag): boolean {
  return Math.abs(a.at.x - b.at.x) * 2 < a.width + b.width && Math.abs(a.at.y - b.at.y) * 2 < a.height + b.height
}

const within = (value: number, least: number, most: number) => (most < least ? (least + most) / 2 : Math.min(Math.max(value, least), most))

export function drawnLines(lines: DimensionLine[], box: Box, frame: Size): DrawnLine[] {
  const small = frame.width < smallFrame
  const placed: Tag[] = []
  return lines.map((line) => {
    const from = { x: box.left + line.fromX * box.width, y: box.top + line.fromY * box.height }
    const to = { x: box.left + line.toX * box.width, y: box.top + line.toY * box.height }
    const text = small ? lineText({ label: '', lengthCm: line.lengthCm }) : lineText(line)
    const width = textWidth(text, small ? 12 : 14) + (small ? 6 : 12)
    const height = small ? thumbHeight : tagHeight
    const hidden = Math.max(from.x, to.x) < -height || Math.min(from.x, to.x) > frame.width + height || Math.max(from.y, to.y) < -height || Math.min(from.y, to.y) > frame.height + height
    const places = [0.5, 0.3, 0.7].map((share) => ({
      at: { x: within(from.x + (to.x - from.x) * share, width / 2, frame.width - width / 2), y: within(from.y + (to.y - from.y) * share, height / 2, frame.height - height / 2) },
      width,
      height,
    }))
    const free = places.find((place) => !placed.some((other) => overlaps(place, other))) ?? (small ? undefined : places[0])
    if (free && !hidden) {
      placed.push(free)
    }
    return { id: line.id, from, to, ticks: [tick(from, from, to, small ? 4 : 8), tick(to, from, to, small ? 4 : 8)], tag: free && !hidden ? { at: free.at, text } : null }
  })
}
