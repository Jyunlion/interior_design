export type Range = [least: number, most: number]

export type SizeRule = { label: string; usual: Range; allowed: Range; whole?: boolean }

export type SizeReading = { cm: number | null; doubt?: string; suggestion?: number; unusable?: boolean }

const mmPerCm = 10
const cmPerMeter = 100

function within(cm: number, [least, most]: Range): boolean {
  return cm >= least && cm <= most
}

function toOneDecimal(cm: number): number {
  return Math.round(cm * mmPerCm) / mmPerCm
}

export function readSize(text: string, { label, usual, allowed, whole = false }: SizeRule): SizeReading {
  const typed = text.normalize('NFKC').replace(/公分|cm/gi, '').replaceAll(',', '').trim()
  if (typed === '') {
    return { cm: null }
  }
  if (!/^\d+(\.\d*)?$|^\.\d+$/.test(typed)) {
    return { cm: null, unusable: true, doubt: '請只填數字，單位是公分' }
  }
  const cm = toOneDecimal(Number(typed))
  const fraction = whole && !Number.isInteger(cm)
  const unusable = fraction || !within(cm, allowed)
  if (within(cm, usual) && !unusable) {
    return { cm }
  }
  const suggestion = [cm / mmPerCm, cm * cmPerMeter]
    .map(whole ? Math.round : toOneDecimal)
    .find((guess) => within(guess, usual) && (cm > usual[1] ? guess < cm : guess > cm))
  if (suggestion !== undefined) {
    return { cm, unusable, suggestion, doubt: `是不是 ${suggestion} 公分？` }
  }
  if (fraction && within(Math.round(cm), allowed)) {
    return { cm, unusable, suggestion: Math.round(cm), doubt: '這裡只收整數公分' }
  }
  return { cm, unusable, doubt: unusable ? `請填 ${allowed[0]} 到 ${allowed[1]} 公分` : `${label} ${cm} 公分比常見的${cm > usual[1] ? '大' : '小'}很多，請再看一次` }
}
