import type { Studio } from '../api/types.ts'

export type StudioGateKind = 'contact' | 'payment'

export const contactGapText = '業主連結會顯示工作室名稱與聯絡方式，你還沒填。'
export const bankGapText = '還沒填匯款帳號，業主打開請款連結會看不到可以匯款的帳號。'
export const setupCardText = '先填工作室資料，業主連結才會有抬頭與匯款帳號。'

const skippedKeyPrefix = 'studioGateSkipped:'
export const setupCardDismissedKey = 'studioSetupCardDismissed'

function blank(value: string | undefined): boolean {
  return !value || value.trim() === ''
}

export function contactMissing(studio: Studio): boolean {
  return blank(studio.name) || (blank(studio.phone) && blank(studio.lineId))
}

export function bankMissing(studio: Studio): boolean {
  return blank(studio.bankAccount)
}

export function studioGaps(studio: Studio, kind: StudioGateKind): string[] {
  const gaps: string[] = []
  if (contactMissing(studio)) {
    gaps.push(contactGapText)
  }
  if (kind === 'payment' && bankMissing(studio)) {
    gaps.push(bankGapText)
  }
  return gaps
}

export function studioIncomplete(studio: Studio): boolean {
  return contactMissing(studio) || bankMissing(studio)
}

function readFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) === '1'
  } catch {
    return false
  }
}

function writeFlag(key: string): void {
  try {
    localStorage.setItem(key, '1')
  } catch {
    return
  }
}

export function gateSkipped(kind: StudioGateKind): boolean {
  return readFlag(skippedKeyPrefix + kind)
}

export function skipGate(kind: StudioGateKind): void {
  writeFlag(skippedKeyPrefix + kind)
}

export function setupCardDismissed(): boolean {
  return readFlag(setupCardDismissedKey)
}

export function dismissSetupCard(): void {
  writeFlag(setupCardDismissedKey)
}

export function studioLink(returnTo: string): string {
  return `/studio?return=${encodeURIComponent(returnTo)}`
}

export function safeReturnPath(raw: string | null): string | null {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) {
    return null
  }
  return raw
}
