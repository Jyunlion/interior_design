export type Point = { x: number; y: number }
export type MarkupTool = 'pen' | 'circle' | 'arrow'
export type Stroke = { tool: MarkupTool; color: string; points: Point[] }

export const markupColors = [
  { value: '#e5231b', label: '紅' },
  { value: '#ffd400', label: '黃' },
  { value: '#ffffff', label: '白' },
]

export const maxMarkupSide = 2000

export function fitSize(width: number, height: number, maxSide = maxMarkupSide): { width: number; height: number } {
  const scale = Math.min(1, maxSide / Math.max(width, height))
  return { width: Math.round(width * scale), height: Math.round(height * scale) }
}

export function lineWidthFor(width: number, height: number): number {
  return Math.max(4, Math.round(Math.max(width, height) / 160))
}

export function toCanvasPoint(clientX: number, clientY: number, rect: { left: number; top: number; width: number; height: number }, canvas: { width: number; height: number }): Point {
  return {
    x: ((clientX - rect.left) / rect.width) * canvas.width,
    y: ((clientY - rect.top) / rect.height) * canvas.height,
  }
}

export function ellipseFor(start: Point, end: Point): { cx: number; cy: number; rx: number; ry: number } {
  return { cx: (start.x + end.x) / 2, cy: (start.y + end.y) / 2, rx: Math.abs(end.x - start.x) / 2, ry: Math.abs(end.y - start.y) / 2 }
}

export function arrowHead(start: Point, end: Point, size: number): [Point, Point] {
  const angle = Math.atan2(end.y - start.y, end.x - start.x)
  const spread = Math.PI / 7
  return [
    { x: end.x - size * Math.cos(angle - spread), y: end.y - size * Math.sin(angle - spread) },
    { x: end.x - size * Math.cos(angle + spread), y: end.y - size * Math.sin(angle + spread) },
  ]
}

export function isMeaningful(stroke: Stroke, minLength: number): boolean {
  const first = stroke.points[0]
  const last = stroke.points[stroke.points.length - 1]
  if (!first || !last) {
    return false
  }
  if (stroke.tool === 'pen') {
    return stroke.points.length > 1
  }
  return Math.hypot(last.x - first.x, last.y - first.y) >= minLength
}

export function drawStroke(context: CanvasRenderingContext2D, stroke: Stroke, lineWidth: number) {
  const first = stroke.points[0]
  const last = stroke.points[stroke.points.length - 1]
  if (!first || !last) {
    return
  }
  context.strokeStyle = stroke.color
  context.lineWidth = lineWidth
  context.lineCap = 'round'
  context.lineJoin = 'round'
  context.shadowColor = 'rgb(0 0 0 / 45%)'
  context.shadowBlur = lineWidth
  context.beginPath()
  if (stroke.tool === 'pen') {
    context.moveTo(first.x, first.y)
    for (const point of stroke.points.slice(1)) {
      context.lineTo(point.x, point.y)
    }
  } else if (stroke.tool === 'circle') {
    const { cx, cy, rx, ry } = ellipseFor(first, last)
    context.ellipse(cx, cy, Math.max(rx, 1), Math.max(ry, 1), 0, 0, Math.PI * 2)
  } else {
    const [left, right] = arrowHead(first, last, lineWidth * 4)
    context.moveTo(first.x, first.y)
    context.lineTo(last.x, last.y)
    context.moveTo(left.x, left.y)
    context.lineTo(last.x, last.y)
    context.lineTo(right.x, right.y)
  }
  context.stroke()
}
