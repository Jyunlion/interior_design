export type Point = { x: number; y: number }
export type Size = { width: number; height: number }
export type View = { zoom: number; x: number; y: number }

export const wholePlan: View = { zoom: 1, x: 0, y: 0 }
export const loupeZoom = 2.5

const leastMaxZoom = 4
const greatestMaxZoom = 14
const sharpestPixel = 1.5

const between = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high)

export const fraction = (value: number) => between(value, 0, 1)

const pinRoom = { side: 18, above: 40, below: 6 }

export function fitted(stage: Size, image: Size): Size {
  if (image.width <= 0 || image.height <= 0 || stage.width <= 0 || stage.height <= 0) {
    return { width: 0, height: 0 }
  }
  const scale = Math.max(0, Math.min((stage.width - 2 * pinRoom.side) / image.width, (stage.height - pinRoom.above - pinRoom.below) / image.height))
  return { width: image.width * scale, height: image.height * scale }
}

export function maxZoom(fit: Size, image: Size): number {
  return fit.width > 0 ? between((image.width / fit.width) * sharpestPixel, leastMaxZoom, greatestMaxZoom) : leastMaxZoom
}

function clampedAxis(offset: number, stage: number, plan: number, before: number, after: number): number {
  const least = stage - plan - after
  return least >= before ? (least + before) / 2 : between(offset, least, before)
}

export function clamped(view: View, stage: Size, fit: Size): View {
  return {
    zoom: view.zoom,
    x: clampedAxis(view.x, stage.width, fit.width * view.zoom, pinRoom.side, pinRoom.side),
    y: clampedAxis(view.y, stage.height, fit.height * view.zoom, pinRoom.above, pinRoom.below),
  }
}

export function zoomedAt(view: View, at: Point, zoom: number): View {
  const ratio = zoom / view.zoom
  return { zoom, x: at.x - (at.x - view.x) * ratio, y: at.y - (at.y - view.y) * ratio }
}

export function onScreen(point: Point, view: View, fit: Size): Point {
  return { x: view.x + point.x * fit.width * view.zoom, y: view.y + point.y * fit.height * view.zoom }
}

export function onPlan(at: Point, view: View, fit: Size): Point {
  if (fit.width <= 0 || fit.height <= 0) {
    return { x: 0.5, y: 0.5 }
  }
  return { x: (at.x - view.x) / (fit.width * view.zoom), y: (at.y - view.y) / (fit.height * view.zoom) }
}

export const isOnPlan = ({ x, y }: Point) => x >= 0 && x <= 1 && y >= 0 && y <= 1

export function centredOn(point: Point, zoom: number, stage: Size, fit: Size): View {
  return { zoom, x: stage.width / 2 - point.x * fit.width * zoom, y: stage.height / 2 - point.y * fit.height * zoom }
}

export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

export const middle = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })

export type Placed<T> = { at: Point; members: T[] }

export function clustered<T>(marks: { mark: T; at: Point }[], reach: number, alone: (mark: T) => boolean): Placed<T>[] {
  const groups: Placed<T>[] = []
  for (const { mark, at } of marks) {
    const near = alone(mark) ? undefined : groups.find((group) => !alone(group.members[0]) && distance(group.at, at) < reach)
    if (near) {
      const count = near.members.length
      near.at = { x: (near.at.x * count + at.x) / (count + 1), y: (near.at.y * count + at.y) / (count + 1) }
      near.members.push(mark)
    } else {
      groups.push({ at, members: [mark] })
    }
  }
  return groups
}

export function spreadZoom(points: Point[], fit: Size, reach: number): number {
  let closest = Infinity
  points.forEach((point, index) => {
    for (const other of points.slice(index + 1)) {
      closest = Math.min(closest, Math.hypot((point.x - other.x) * fit.width, (point.y - other.y) * fit.height))
    }
  })
  return closest > 0 ? (reach / closest) * 1.15 : Infinity
}
