const moneyFormat = new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 0 })

export function formatMoney(amount: number): string {
  const sign = amount < 0 ? '-' : ''
  return `${sign}NT$ ${moneyFormat.format(Math.abs(amount))}`
}

export function formatAmount(amount: number): string {
  return `${amount < 0 ? '−' : ''}${moneyFormat.format(Math.abs(amount))}`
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
  const cleaned = withoutSeparators(text)
  return /^-?\d+(\.\d{1,3})?$/.test(cleaned) ? Math.round(Number(cleaned) * 1000) : null
}

export function halfWidth(text: string): string {
  return text.replace(/[\uFF01-\uFF5E\u3000]/g, (char) =>
    char === '\u3000' ? ' ' : String.fromCharCode(char.charCodeAt(0) - 0xfee0),
  )
}

export function onlyDigits(text: string): string {
  return halfWidth(text).replace(/\D/g, '')
}

function withoutSeparators(text: string): string {
  return halfWidth(text).replace(/[,\s]/g, '')
}

export function parseWholeNumber(text: string): number | null {
  const cleaned = withoutSeparators(text)
  return /^-?\d+$/.test(cleaned) ? Number(cleaned) : null
}

const wanAmount = /^(-?)(\d+)(?:\.(\d{1,4}))?萬元?$/

export function parseMoney(text: string): number | null {
  const cleaned = withoutSeparators(text)
  const match = wanAmount.exec(cleaned)
  if (!match) {
    return parseWholeNumber(cleaned.replace(/元$/, ''))
  }
  const [, minus, wan, fraction = ''] = match
  const amount = Number(wan + fraction.padEnd(4, '0'))
  return minus ? 0 - amount : amount
}

export const moneyExample = '請填整數金額，例如 300,000 或 30 萬'

export type MoneyReading = { understood: string; problem: string }

export function readMoney(text: string): MoneyReading {
  if (text.trim() === '' || /^-?[\d,\s]+$/.test(text)) {
    return { understood: '', problem: '' }
  }
  const amount = parseMoney(text)
  return amount === null ? { understood: '', problem: `看不懂「${text.trim()}」，${moneyExample}` } : { understood: `＝ ${unbrokenMoney(amount)}`, problem: '' }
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
  return `${formatDate(iso)} ${timeInTaipei(iso)}`
}

export function timeInTaipei(iso: string): string {
  return formatShortDateTime(iso).split(' ')[1]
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

export function formatNearDate(iso: string | null): string {
  const date = formatDate(iso)
  const thisYear = `${todayInTaipei().slice(0, 4)}/`
  return date.startsWith(thisYear) ? date.slice(thisYear.length) : date
}

export function formatNearDateTime(iso: string | null): string {
  return iso ? `${formatNearDate(iso)} ${timeInTaipei(iso)}` : ''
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

export function spentPercent(spent: number, whole: number): number {
  return spent < whole ? filledPercent(spent, whole) : Math.round((spent / whole) * 100)
}

export function filledPercent(value: number, total: number): number {
  const ratio = tapeRatio(value, total)
  return ratio < 1 ? Math.min(99, Math.round(ratio * 100)) : 100
}

export function changeAmountText(total: number): string {
  if (total === 0) {
    return '金額不變'
  }
  return total > 0 ? `追加 ${formatMoney(total)}` : `減少 ${formatMoney(-total)}`
}

export function quantityText(quantity: number): string {
  return quantity > 1 ? ` ×${quantity}` : ''
}

export function optionLetter(index: number): string {
  return String.fromCharCode(65 + index)
}
