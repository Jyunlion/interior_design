export type OutlineBox = { width: number; height: number }

export const outlineEdge = 1.5

export function fittingScale({ lengthCm, widthCm }: { lengthCm: number; widthCm: number }, box: OutlineBox): number {
  return Math.min((box.width - outlineEdge * 2) / lengthCm, (box.height - outlineEdge * 2) / widthCm)
}
