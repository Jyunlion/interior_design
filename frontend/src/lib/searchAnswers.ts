import type { SearchAnswer } from '../api/types.ts'
import { caseHistoryPath } from './caseHistoryPath.ts'
import { caseLookbackPath, lookbackName } from './caseLookbackPath.ts'
import { monthDay } from './dateText.ts'
import { formatMoney, todayInTaipei } from './format.ts'
import { moveInPath } from './casePlaces.ts'
import { moveInDay, moveInEarlier, moveInTitle } from './moveIn.ts'
import { quotePath } from './quoteLinks.ts'
import { quoteStatusLabels } from './search.ts'
import { messageWithLink, shareUrl } from './share.ts'
import { spacePath } from './spacePaths.ts'
import { missingText, settledText, thingCount, viewSpace } from './spaceSheet.ts'
import { progressMessage } from './progressStage.ts'

export type AnswerView = { key: string; to: string; title: string; client: string; ended: string; lines: string[]; crew?: { name: string; phone: string; visitId: number }; progress?: { url: string; message: string } }

type Told = Pick<AnswerView, 'to' | 'lines'> & Partial<AnswerView> & { what: string }

const endedLabels: Record<SearchAnswer['state'], string> = { running: '', finished: '已完工', archived: '已封存' }

function daysText(startsOn: string, endsOn: string): string {
  return startsOn === endsOn ? monthDay(startsOn) : `${monthDay(startsOn)}到${monthDay(endsOn)}`
}

function spaceTold({ caseId }: SearchAnswer, { sheet, choices, scheduled }: NonNullable<SearchAnswer['space']>): Told {
  const view = viewSpace(caseId, { choices, scheduled }, sheet)
  const missing = missingText(view)
  const settled = settledText(view) || (thingCount(sheet) > 0 ? '還沒列要定的' : '')
  return { what: sheet.name, to: spacePath(caseId, sheet.name), lines: [missing ? `${settled}，還差：${missing}` : settled] }
}

function tradeTold({ caseId, trade = '', visits = [] }: SearchAnswer): Told {
  const reachable = visits.find(({ phone }) => phone)
  return {
    what: trade,
    to: `/cases/${caseId}?tab=schedule`,
    lines: visits.length === 0 ? ['還沒排進場'] : visits.map((visit) => [daysText(visit.startsOn, visit.endsOn), visit.crewName || '還沒找師傅', visit.done ? '做完了' : visit.confirmed ? '師傅已確認' : ''].filter(Boolean).join('・')),
    crew: reachable && { name: reachable.crewName, phone: reachable.phone, visitId: reachable.id },
  }
}

function quoteTold({ caseId, quotes = [] }: SearchAnswer): Told {
  const [latest] = quotes
  return {
    what: '報價',
    to: latest ? quotePath(latest.id, caseId) : `/cases/${caseId}?tab=quotes`,
    lines: latest ? quotes.map(({ version, status, total }) => `第 ${version} 版・${quoteStatusLabels[status]}・${formatMoney(total)}`) : ['還沒有報價'],
  }
}

function dueText({ dueOn, daysOverdue, requested, transferReported }: NonNullable<SearchAnswer['payments']>[number]): string {
  if (!requested) {
    return '下一期，還沒請款'
  }
  if (transferReported) {
    return '業主說匯了，等你對帳'
  }
  if (daysOverdue > 0) {
    return `逾期 ${daysOverdue} 天`
  }
  return dueOn ? `${monthDay(dueOn)}前付` : '等業主付款'
}

function paymentTold({ caseId, payments = [] }: SearchAnswer): Told {
  return { what: '請款', to: `/cases/${caseId}?tab=payments`, lines: payments.length === 0 ? ['沒有要收的'] : payments.map((payment) => `${payment.label} ${formatMoney(payment.amount)}・${dueText(payment)}`) }
}

function progressTold({ caseId, caseName, clientName, progressToken }: SearchAnswer): Told {
  const url = progressToken ? shareUrl(progressToken) : ''
  return {
    what: '業主進度頁',
    to: `/cases/${caseId}`,
    lines: url ? [] : ['還沒產生連結，到案件頁傳給業主'],
    progress: url ? { url, message: messageWithLink(progressMessage({ name: caseName, clientName }, true), progressToken ?? '') } : undefined,
  }
}

function moveInTold({ caseId, moveIn = [] }: SearchAnswer): Told {
  const today = todayInTaipei()
  const dated = moveIn.some(({ on }) => on)
  return {
    what: moveInTitle,
    to: dated ? moveInPath(caseId) : `/cases/${caseId}?tab=schedule`,
    lines: dated ? moveIn.map((item) => [`${item.name}：${moveInDay(item, today)}`, moveInEarlier(item).replace(/。$/, '')].filter(Boolean).join('，')) : ['日期還沒定，排好工班就推得出來'],
  }
}

function told(answer: SearchAnswer): Told {
  if (answer.space) {
    return spaceTold(answer, answer.space)
  }
  switch (answer.kind) {
    case 'trade':
      return tradeTold(answer)
    case 'quote':
      return quoteTold(answer)
    case 'payment':
      return paymentTold(answer)
    case 'progress':
      return progressTold(answer)
    case 'history':
      return { what: '確認紀錄', to: caseHistoryPath(answer.caseId), lines: ['業主哪一天確認、簽了什麼'] }
    case 'move_in':
      return moveInTold(answer)
    case 'lookback':
      return { what: lookbackName, to: caseLookbackPath(answer.caseId), lines: ['賺多少、哪個工種報少了'] }
    default:
      return { what: '', to: `/cases/${answer.caseId}`, lines: [] }
  }
}

export function viewAnswer(answer: SearchAnswer): AnswerView {
  const { what, ...rest } = told(answer)
  const { caseId, caseName, clientName, kind, state } = answer
  return {
    ...rest,
    key: `${kind}-${caseId}-${what}`,
    title: [caseName, what].filter(Boolean).join('・'),
    client: caseName.includes(clientName.trim()) ? '' : clientName.trim(),
    ended: endedLabels[state],
  }
}

const unfinishedZhuyin = /[\u3105-\u312f\u02c7\u02ca\u02cb\u02d9]/

export const halfTyped = (query: string) => unfinishedZhuyin.test(query)
