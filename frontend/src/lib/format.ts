const moneyFormat = new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 0 })

export function formatMoney(amount: number): string {
  const sign = amount < 0 ? '-' : ''
  return `${sign}NT$ ${moneyFormat.format(Math.abs(amount))}`
}

export function unbrokenMoney(amount: number): string {
  return wholeAmounts(formatMoney(amount))
}

export function wholeAmounts(text: string): string {
  return text.replaceAll('NT$ ', 'NT$\u00a0')
}

export function formatQuantity(quantityMilli: number): string {
  const value = quantityMilli / 1000
  return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(3)))
}

export function parseQuantity(text: string): number | null {
  const trimmed = text.trim()
  if (!/^-?\d+(\.\d{1,3})?$/.test(trimmed)) {
    return null
  }
  return Math.round(Number(trimmed) * 1000)
}

export function parseMoney(text: string): number | null {
  const cleaned = text.replace(/[,\s]/g, '')
  if (!/^-?\d+$/.test(cleaned)) {
    return null
  }
  return Number(cleaned)
}

export function lineAmount(quantityMilli: number, unitPrice: number): number {
  const product = quantityMilli * unitPrice
  const sign = product < 0 ? -1 : 1
  return sign * Math.floor((Math.abs(product) + 500) / 1000)
}

export function formatDateTime(iso: string | null): string {
  if (!iso) {
    return ''
  }
  return new Date(iso).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', hour12: false })
}

export function formatShortDateTime(iso: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei',
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(iso))
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? ''
  return `${Number(part('month'))}/${Number(part('day'))} ${part('hour')}:${part('minute')}`
}

export function formatShortDate(iso: string): string {
  return formatShortDateTime(iso).split(' ')[0]
}

export function formatDate(iso: string | null): string {
  if (!iso) {
    return ''
  }
  return new Date(iso).toLocaleDateString('zh-TW', { timeZone: 'Asia/Taipei' })
}

export function todayInTaipei(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Taipei' })
}

export function runningTotals(amounts: number[]): number[] {
  let running = 0
  return amounts.map((amount) => (running += amount))
}

export function tapeRatio(value: number, total: number): number {
  if (total <= 0) {
    return 0
  }
  return Math.min(Math.max(value / total, 0), 1)
}
