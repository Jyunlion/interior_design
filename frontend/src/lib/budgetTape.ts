export type TapeScale = { from: number; to: number; labels: number[]; step: number }

const steps = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000].map((thousands) => thousands * 1000)
const mostLabels = 6

export function tapeScale(original: number, target: number, now: number): TapeScale {
  const gap = Math.max(Math.abs(original - target), target * 0.04, 1000)
  const from = Math.max(Math.min(Math.min(original, target) - gap * 0.6, now - gap * 0.25), 0)
  const to = Math.max(original, target, now) + gap * 0.12
  const step = steps.find((size) => (to - from) / size <= mostLabels) ?? steps[steps.length - 1]
  const labels: number[] = []
  for (let at = Math.ceil(from / step) * step; at < to; at += step) {
    labels.push(at)
  }
  return { from, to, labels, step }
}

export function tapePercent({ from, to }: Pick<TapeScale, 'from' | 'to'>, amount: number): number {
  return Math.min(Math.max(((amount - from) * 100) / (to - from), 0), 100)
}

export function inWanText(amount: number): string {
  return String(Math.round(amount / 1000) / 10)
}

const roomForTarget = 0.12

export function shownLabels({ from, to, labels }: TapeScale, target: number): number[] {
  return labels.filter((amount) => Math.abs(amount - target) > (to - from) * roomForTarget)
}
