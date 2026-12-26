import type { PhoneAgreement, PhoneAgreementKind, PhoneAgreementPlace, PhoneAgreementVisit, PlacedPhoneAgreement } from '../api/types.ts'
import { monthDay, taipeiDay } from './dateText.ts'
import { toCrew } from './myWords.ts'
import { formatDayRange } from './schedule.ts'

export const maxPhoneAgreement = 200

export const phoneAgreementLabels: Record<PhoneAgreementKind, string> = { date: '日期', price: '價錢', method: '做法', other: '其他' }

export const phoneAgreementKinds: PhoneAgreementKind[] = ['date', 'price', 'method', 'other']

const saysPrice = /\d{3,}|\d\s*[元塊萬]|[一二三四五六七八九十百兩]+(?:千|萬|塊)|工錢|加錢|加價|免費|不加/
const saysDate = /\d\s*[/月號]\s*\d*|[一二三四五六七八九十]號|禮拜|星期|[這下]週|明天|後天|早上|上午|下午|改期|延後|提早|進場/

export function guessedKind(text: string): PhoneAgreementKind | null {
  if (!text.trim()) {
    return null
  }
  return saysPrice.test(text) ? 'price' : saysDate.test(text) ? 'date' : 'method'
}

export function visitChoiceText({ caseName, trade, startsOn, endsOn }: PhoneAgreementVisit): string {
  return [caseName, trade.trim(), formatDayRange(startsOn, endsOn)].filter(Boolean).join('・')
}

const justNowMs = 7_200_000

function when(agreedAt: string, now: Date): string {
  if (now.getTime() - new Date(agreedAt).getTime() < justNowMs) {
    return '剛剛'
  }
  const day = taipeiDay(agreedAt)
  return day === taipeiDay(now.toISOString()) ? '今天' : `${monthDay(day)} `
}

export function phoneAgreementMessage({ text, crewName, agreedAt }: PhoneAgreement, visit: Omit<PhoneAgreementVisit, 'id' | 'caseId'> | null, now = new Date()): string {
  const lines = [
    `${when(agreedAt, now)}電話講好：`,
    ...(visit ? [`「${visit.caseName}」${visit.trade.trim()} ${formatDayRange(visit.startsOn, visit.endsOn)}`] : []),
    `・${text}`,
    '沒問題的話回我一聲，謝謝！',
  ]
  return toCrew(crewName, lines.join('\n'))
}

const changed = 'phone-agreements-changed'

export function announceAgreement({ visit }: PlacedPhoneAgreement, contactId: number): void {
  announceVisit(visit?.id ?? 0, contactId)
}

export function announceVisit(visitId: number, contactId: number): void {
  window.dispatchEvent(new CustomEvent<PhoneAgreementPlace>(changed, { detail: { visitId, contactId } }))
}

export function onAgreement(place: PhoneAgreementPlace, act: () => void): () => void {
  const listen = (event: Event) => {
    const { visitId, contactId } = (event as CustomEvent<PhoneAgreementPlace>).detail
    if ((place.visitId > 0 && place.visitId === visitId) || (place.contactId > 0 && place.contactId === contactId)) {
      act()
    }
  }
  window.addEventListener(changed, listen)
  return () => window.removeEventListener(changed, listen)
}
