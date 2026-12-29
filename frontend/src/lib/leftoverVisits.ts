import type { LeftoverVisit } from '../api/types.ts'
import { sameDates, shortRange } from './crewDateChange.ts'
import { formatShortDateTime, unbrokenMoney } from './format.ts'
import { toCrew } from './myWords.ts'
import { shareUrl } from './share.ts'
import { formatDayRange } from './dateText.ts'
import { tradeHeading } from './tradeGroups.ts'

export function visitName({ trade, crewName }: Pick<LeftoverVisit, 'trade' | 'crewName'>): string {
  return [trade, crewName].filter(Boolean).join('・')
}

export function keptRecordsText({ claimedPay, workerDays }: Pick<LeftoverVisit, 'claimedPay' | 'workerDays'>): string {
  const kept = [claimedPay > 0 && `請款 ${unbrokenMoney(claimedPay)}`, workerDays > 0 && `出工 ${workerDays} 工`].filter(Boolean)
  return kept.length > 0 ? `會留著：${kept.join('、')}` : ''
}

export function toldText(visit: LeftoverVisit): string {
  if (!visit.told) {
    return '還沒跟他說過日期'
  }
  return sameDates(visit.told, visit) ? '跟他說過了' : `跟他說過 ${shortRange(visit.told)}`
}

export function needsNotice({ told, toldOffAt, seenOffAt }: LeftoverVisit): boolean {
  return told !== null && toldOffAt === null && seenOffAt === null
}

export function calledOffStatus(visit: LeftoverVisit): string {
  const { told, toldOffAt, seenOffAt } = visit
  if (seenOffAt) {
    return `✓ 師傅 ${formatShortDateTime(seenOffAt)} 看過不用來了`
  }
  if (toldOffAt) {
    return `✓ ${formatShortDateTime(toldOffAt)} 已傳`
  }
  if (!told) {
    return '沒跟他說過日期，不用通知'
  }
  return sameDates(told, visit) ? '他還以為要來，還沒告訴他取消' : `他還以為 ${shortRange(told)} 要來，還沒告訴他取消`
}

export function calledOffMessage(visit: LeftoverVisit): string {
  const { startsOn, endsOn } = visit.told ?? visit
  return toCrew(visit.crewName, [
    `「${visit.caseName}」${tradeHeading(visit.trade)}原本 ${formatDayRange(startsOn, endsOn)}的進場取消，這次不用過來了。`,
    ...(visit.claimedPay > 0 ? ['之前的請款照常處理。'] : []),
    ...(visit.shareToken ? [`詳情請看連結：${shareUrl(visit.shareToken)}`] : []),
    '不好意思，有問題再跟我說，謝謝！',
  ].join('\n'))
}
