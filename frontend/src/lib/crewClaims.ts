import type { CrewClaim, CrewContactClaim, ShareCrewClaimStatus, ShareCrewLabor, ShareCrewPay } from '../api/types.ts'
import { laborPayDue } from './crewLabor.ts'
import { crewPayRemaining } from './crewPay.ts'
import { formatMoney, parseMoney } from './format.ts'
import { crewGreeting } from './greeting.ts'
import { countedPay } from './payBalance.ts'

export const crewClaimsAnchor = 'crew-claims'

export const maxClaimAmount = 99_999_999
export const maxClaimDescription = 200
export const maxClaimPhotos = 3

const statusLabels: Record<ShareCrewClaimStatus, string> = {
  pending: '待核對',
  recorded: '已記帳',
  paid: '已付款',
  returned: '退回',
  withdrawn: '已撤回',
}

const statusBadges: Record<ShareCrewClaimStatus, string> = {
  pending: 'open',
  recorded: 'sent',
  paid: 'paid',
  returned: 'rejected',
  withdrawn: 'draft',
}

export function claimStatusLabel(status: ShareCrewClaimStatus): string {
  return statusLabels[status]
}

export function claimStatusBadge(status: ShareCrewClaimStatus): string {
  return statusBadges[status]
}

export function designerClaimStatus(claim: Pick<CrewClaim, 'status' | 'expensePaid'>): ShareCrewClaimStatus {
  return claim.status === 'recorded' && claim.expensePaid ? 'paid' : claim.status
}

export function parseClaimAmount(text: string): number | null {
  const amount = parseMoney(text)
  return amount !== null && amount > 0 && amount <= maxClaimAmount ? amount : null
}

export function pendingClaimCount(claims: { status: ShareCrewClaimStatus }[]): number {
  return claims.filter((claim) => claim.status === 'pending').length
}

export function claimPayee(claim: Pick<CrewClaim, 'crewName' | 'claimant'>): string {
  return claim.crewName.trim() || claim.claimant
}

export function crewClaimReply(
  claim: Pick<CrewClaim, 'crewName' | 'claimant' | 'amount' | 'status' | 'returnReason'> & Partial<Pick<CrewClaim, 'expensePaid' | 'expenseAmount'>>,
): string {
  const greeting = crewGreeting(claim.crewName || claim.claimant, '師傅您好')
  const asked = `您請款的 ${formatMoney(claim.amount)}`
  if (claim.status === 'returned') {
    return `${greeting}，${asked} 先退回：${claim.returnReason}。麻煩在連結按「修改後重送」，謝謝！連結：`
  }
  const adjusted = claim.expenseAmount != null && claim.expenseAmount !== claim.amount
  if (adjusted) {
    return `${greeting}，${asked}，我核對後記 ${formatMoney(claim.expenseAmount ?? 0)}，${claim.expensePaid ? '也付款了' : '付款後連結會顯示「已付款」'}。連結：`
  }
  if (claim.expensePaid) {
    return `${greeting}，${asked} 我核對好也付款了，連結會顯示「已付款」。連結：`
  }
  return `${greeting}，${asked} 我核對好也記帳了，付款後連結會顯示「已付款」。連結：`
}

export function claimMonthDay(date: string): string {
  const [, month, day] = date.split('-')
  return `${Number(month)}/${Number(day)}`
}

export function statementClaimStatus(claim: { status: ShareCrewClaimStatus; resubmitted: boolean }): { label: string; badge: string } {
  if (claim.status === 'returned' && claim.resubmitted) {
    return { label: '已重送', badge: 'sent' }
  }
  return { label: claimStatusLabel(claim.status), badge: claimStatusBadge(claim.status) }
}

type BatchClaim = Pick<CrewContactClaim, 'caseName' | 'trade' | 'amount' | 'description'>

export function crewClaimsTotal(claims: Pick<CrewContactClaim, 'amount'>[]): number {
  return claims.reduce((sum, claim) => sum + claim.amount, 0)
}

export function crewClaimsBatchReply(name: string, claims: BatchClaim[], paid: { paidOn: string } | null, hasLink: boolean, expectedPayOn = ''): string {
  const recorded = expectedPayOn ? `我核對好也記帳了，預計 ${claimMonthDay(expectedPayOn)} 匯款` : '我核對好也記帳了'
  const done = paid ? `我核對好也付款了（${claimMonthDay(paid.paidOn)} 匯出）` : recorded
  const lines = claims.map(
    (claim) => `・${[claim.caseName, claim.trade.trim(), formatMoney(claim.amount), claim.description].filter(Boolean).join(' ')}`,
  )
  const after = paid ? '對帳單會顯示「已付」' : '付款後對帳單會顯示「已付」'
  return [
    `${crewGreeting(name, '師傅您好')}，您請款的 ${claims.length} 筆${done}：`,
    ...lines,
    `合計 ${formatMoney(crewClaimsTotal(claims))}，${after}。${hasLink ? '對帳單：' : '謝謝！'}`,
  ].join('\n')
}

export type CrewClaimsSummary = { text: string; returned: number }

export function openReturnedClaims<T extends { status: ShareCrewClaimStatus; resubmitted: boolean }>(claims: T[]): T[] {
  return claims.filter((claim) => claim.status === 'returned' && !claim.resubmitted)
}

export function crewClaimable(crew: { pay?: ShareCrewPay | null; labor?: ShareCrewLabor | null }): number {
  if (crew.labor) {
    return laborPayDue(crew.labor.dayRate, crew.labor.days, countedPay(crew.labor)).due
  }
  return crew.pay ? crewPayRemaining(crew.pay) : 0
}

export function defaultClaimDescription(crew: { trade: string; pay?: ShareCrewPay | null; labor?: ShareCrewLabor | null }): string {
  if (crew.labor) {
    return `${crew.trade}點工工錢`
  }
  return crew.pay ? `${crew.trade}議定工錢` : ''
}

export function crewClaimsSummary(claims: { status: ShareCrewClaimStatus; resubmitted: boolean }[], claimable = 0): CrewClaimsSummary {
  const returned = openReturnedClaims(claims).length
  const count = (status: ShareCrewClaimStatus) => claims.filter((claim) => claim.status === status).length
  const parts = [
    returned > 0 ? `${returned} 筆被退回，請看原因` : '',
    claimable > 0 ? `還可請 ${formatMoney(claimable)}` : '',
    count('pending') > 0 ? `${count('pending')} 筆待核對` : '',
    count('recorded') > 0 ? `已記帳 ${count('recorded')} 筆` : '',
    count('paid') > 0 ? `已付款 ${count('paid')} 筆` : '',
  ].filter(Boolean)
  return { text: parts.join('・'), returned }
}
