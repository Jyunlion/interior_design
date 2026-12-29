import type { Case, Studio } from '../api/types.ts'
import { studioIncomplete, studioLink } from './studioProfile.ts'

export const firstDayCaseLimit = 3

export type FirstDayStep = { label: string; hint: string; done: boolean; to: string | null }

export function quoteVisibleInList(c: Case): boolean {
  return c.summary.confirmedQuoteTotal > 0 || c.summary.quoteWaitingDays !== null
}

export function mightBeFirstDay(cases: Case[]): boolean {
  return cases.length <= firstDayCaseLimit && !cases.some(quoteVisibleInList)
}

export function firstDaySteps(studio: Studio | null, cases: Case[]): FirstDayStep[] {
  const firstCase = cases[0]
  return [
    {
      label: '填工作室資料與匯款帳號',
      hint: '業主打開連結會看到你的抬頭與匯款帳號',
      done: studio !== null && !studioIncomplete(studio),
      to: studioLink('/', 'payment'),
    },
    { label: '新增案件', hint: '姓名、電話、坪數、預算，知道多少填多少', done: Boolean(firstCase), to: firstCase ? `/cases/${firstCase.id}` : '/cases/new' },
    {
      label: '做第一份報價',
      hint: firstCase ? '可從項目庫挑常用項目，很快就能完成' : '新增案件後就能開始做報價',
      done: false,
      to: firstCase ? `/cases/${firstCase.id}?tab=quotes` : null,
    },
  ]
}
