import type { CrewRequest, ShareCrewRequest } from '../api/types.ts'
import { formatShortDateTime } from './format.ts'
import { crewGreeting } from './greeting.ts'
import { addDays, formatDay } from './schedule.ts'

export const crewRequestsAnchor = 'crew-requests'

export const crewRequestPicks = ['材料不夠', '需要業主確認', '需要先清場', '需要先送料'] as const

export type CrewRequestPick = (typeof crewRequestPicks)[number] | ''

const separator = '：'

export function composeItem(pick: CrewRequestPick, text: string): string {
  const detail = text.replace(/\s+/g, ' ').trim()
  if (!pick) {
    return detail
  }
  return detail ? `${pick}${separator}${detail}` : pick
}

export type NeededChoice = { label: string; date: string }

export function neededChoices(today: string): NeededChoice[] {
  return [
    { label: '今天', date: today },
    { label: '明天', date: addDays(today, 1) },
    { label: '後天', date: addDays(today, 2) },
  ]
}

export function requestSummary(request: Pick<ShareCrewRequest, 'item' | 'quantity'>): string {
  return request.quantity ? `${request.item}（${request.quantity}）` : request.item
}

export function neededLabel(neededOn: string): string {
  return neededOn ? `${formatDay(neededOn)} 前要` : ''
}

export function openCount(requests: Pick<ShareCrewRequest, 'status'>[]): number {
  return requests.filter((request) => request.status === 'open').length
}

export function crewRequestReply(request: CrewRequest): string {
  const greeting = crewGreeting(request.crewName || request.requester, '師傅您好')
  const asked = `您要的「${requestSummary(request)}」`
  if (request.status === 'open') {
    return `${greeting}，${asked}我收到了，處理好再跟您說。進度可以看連結：`
  }
  const answer = request.reply ? `：${request.reply}` : '已經處理好了'
  return `${greeting}，${asked}${answer}。有問題再跟我說，謝謝！連結裡也看得到：`
}

export function lineSentLabel(lineSentAt: string | null | undefined): string {
  if (!lineSentAt) {
    return ''
  }
  const [day] = formatShortDateTime(lineSentAt).split(' ')
  return `✓ 已傳 LINE ${day}`
}
