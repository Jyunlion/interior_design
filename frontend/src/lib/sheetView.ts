import type { Point, Size, View } from './planView.ts'

export const wholeSheet: View = { zoom: 1, x: 0, y: 0 }

const closeUp = 2.5
const leastMaxZoom = 4
const greatestMaxZoom = 14

export function sheetFit(stage: Size, image: Size): Size {
  if (image.width <= 0 || image.height <= 0 || stage.width <= 0 || stage.height <= 0) {
    return { width: 0, height: 0 }
  }
  const scale = Math.min(stage.width / image.width, stage.height / image.height)
  return { width: image.width * scale, height: image.height * scale }
}

export function mostZoom(fit: Size, image: Size): number {
  return fit.width > 0 ? Math.min(Math.max((image.width / fit.width) * 1.5, leastMaxZoom), greatestMaxZoom) : leastMaxZoom
}

const keptOnAxis = (offset: number, stage: number, sheet: number) => (sheet <= stage ? (stage - sheet) / 2 : Math.min(Math.max(offset, stage - sheet), 0))

export function keptOnStage(view: View, stage: Size, fit: Size): View {
  return { zoom: view.zoom, x: keptOnAxis(view.x, stage.width, fit.width * view.zoom), y: keptOnAxis(view.y, stage.height, fit.height * view.zoom) }
}

export function closeUpZoom(stage: Size, fit: Size, most: number): number {
  return fit.width > 0 ? Math.min(Math.max(closeUp, stage.width / fit.width, stage.height / fit.height), most) : 1
}

export type Tap = Point & { at: number }

const doubleTapMs = 320
const doubleTapReach = 32

export const isDoubleTap = (first: Tap | null, second: Tap) => first !== null && second.at - first.at < doubleTapMs && Math.hypot(second.x - first.x, second.y - first.y) < doubleTapReach

export type Shape = Size

const sameShapeWithin = 0.02

const ratio = ({ width, height }: Shape) => width / height

export function sameShape(a: Shape, b: Shape): boolean {
  return Math.abs(ratio(a) / ratio(b) - 1) <= sameShapeWithin
}

export function placeInside(point: Point, inner: Shape, frame: Shape): Point {
  const scale = Math.min(frame.width / inner.width, frame.height / inner.height)
  const width = (inner.width * scale) / frame.width
  const height = (inner.height * scale) / frame.height
  return { x: (1 - width) / 2 + point.x * width, y: (1 - height) / 2 + point.y * height }
}
