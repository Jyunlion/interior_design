import type { DimensionLine } from '../api/types.ts'

export function lineText({ label, lengthCm }: Pick<DimensionLine, 'label' | 'lengthCm'>): string {
  return [label, lengthCm > 0 ? lengthCm : '？'].filter(Boolean).join(' ')
}

export function altWithDimensions(alt: string, lines: DimensionLine[]): string {
  const measured = lines.filter(({ lengthCm }) => lengthCm > 0)
  return alt && measured.length > 0 ? `${alt}，標了${measured.map((line) => `${lineText(line)} 公分`).join('、')}` : alt
}
