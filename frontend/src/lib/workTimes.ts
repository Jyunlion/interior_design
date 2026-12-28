import type { WorkCalendar } from '../api/types.ts'
import { closedDays, openDays, weekdayRuns } from './siteWall.ts'

export type WorkTimes = { days: string; hours: string; closed: string; saidDays: string }

const weekday = '(?:週|周|星期|禮拜)[一二三四五六日天]'
const span = `${weekday}(?:\\s*(?:[～~–—-]|至|到|、|及|和|與)\\s*(?:週|周|星期|禮拜)?[一二三四五六日天](?![0-9一-龥]*[樓號]))*`
const dayWords = `(?:${span}|平常日|平日|工作日|每天|每日|(?:國定|例)?假日|週末|周末|連假)`
const refusal = '(?:都|全天|全日|皆|均)?\\s*(?:不能|不可以|不可|不得|禁止|不|停|休)(?:施工|開工|動工|工|休息|息)|(?:公休|休息|停工|休)'
const joins = '\\s*[、及和與，,]?\\s*'
const refused = new RegExp(`${dayWords}(?:${joins}${dayWords})*\\s*(?:${refusal})`, 'g')
const said = new RegExp(dayWords, 'g')
const timed = new RegExp(`${dayWords}(?:${joins}${dayWords})*(?:可|可以)?(?:施工)?[：:]?(?=\\s*(?:(?:上午|早上|下午|中午|早)\\s*)?\\d|\\s*[）)]?\\s*$)`, 'g')
const weekdayNames = '日一二三四五六'

function daysNamed(words: string): number[] {
  if (/^每/.test(words)) {
    return [0, 1, 2, 3, 4, 5, 6]
  }
  if (/^(平|工作)/.test(words)) {
    return [1, 2, 3, 4, 5]
  }
  if (/末$/.test(words)) {
    return [6, 0]
  }
  const days: number[] = []
  let ranged = false
  for (const letter of words.replaceAll('天', '日').replace(/星期|禮拜|週|周/g, '')) {
    const day = weekdayNames.indexOf(letter)
    if (day < 0) {
      ranged = /[～~–—\-至到]/.test(letter) || (ranged && /\s/.test(letter))
      continue
    }
    for (let next = days.at(-1) ?? day; ranged && next !== day; next = (next + 1) % 7) {
      days.push(next)
    }
    days.push(day)
    ranged = false
  }
  return days
}

const tidied = (text: string) =>
  text
    .replace(/[（(]\s*[）)]/g, '')
    .replace(/\s*([，,；;、。])(?:\s*[，,；;、。])+/g, '$1')
    .replace(/^[\s，,；;、。：:及和與]+|[\s，,；;、。：:及和與（(]+$/g, '')

function sameDays(a: number[], b: number[]): boolean {
  return a.length === b.length && a.every((day) => b.includes(day))
}

export function workTimes(calendar: WorkCalendar, workHours: string): WorkTimes {
  const closed = closedDays(calendar)
  const open = [0, 1, 2, 3, 4, 5, 6].filter((day) => !calendar.offWeekdays.includes(day))
  const working = tidied(workHours.replace(refused, ''))
  const phrases = working.match(timed) ?? []
  const named = [...new Set(phrases.flatMap((phrase) => phrase.match(said) ?? []).flatMap(daysNamed))]
  const saidDays = named.length > 0 && !sameDays(named, open) ? weekdayRuns(named) : ''
  return phrases.length > 1 ? { days: '', hours: working, closed, saidDays } : { days: openDays(calendar), hours: tidied(working.replace(timed, '')), closed, saidDays }
}

export function workTimesLine({ days, hours }: WorkTimes): string {
  return [days, hours].filter(Boolean).join(' ')
}
