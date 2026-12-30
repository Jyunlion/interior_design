export type OutlineBox = { width: number; height: number }

export const outlineEdge = 1.5

export function fittingScale({ lengthCm, widthCm }: { lengthCm: number; widthCm: number }, box: OutlineBox): number {
  return Math.min((box.width - outlineEdge * 2) / lengthCm, (box.height - outlineEdge * 2) / widthCm)
}

export const rowOutline: OutlineBox = { width: 60, height: 48 }

export function sharedScale(rooms: { lengthCm: number; widthCm: number }[], box: OutlineBox): number {
  return Math.min(...rooms.map((room) => fittingScale(room, box)))
}
