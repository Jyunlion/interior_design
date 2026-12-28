import type { CrewCaseRecord, CrewContact, CrewJobRecord, CrewRecord, CrewTrack } from '../api/types.ts'
import { pastDayRange } from './crews.ts'
import { unbrokenMoney } from './format.ts'

export const maxCrewMemo = 60

function dateFacts({ jobs, kept, asked }: CrewTrack): string {
  const unknown = jobs - kept - asked
  return [kept > 0 && `${kept} 次照排定日期做完`, asked > 0 && `${asked} 次請求改期`, unknown > 0 && `${unknown} 次看不出有沒有照日期`].filter(Boolean).join('，')
}

function defectFacts({ defects, failedRechecks }: Pick<CrewTrack, 'defects' | 'failedRechecks'>): string {
  if (defects === 0) {
    return ''
  }
  return failedRechecks > 0 ? `缺失 ${defects} 項，${failedRechecks} 項複驗沒過` : `缺失 ${defects} 項`
}

export function recordLines(record: CrewRecord): string[] {
  const shared = record.cases.filter(({ defectsShared }) => defectsShared).length
  const quality = [defectFacts(record), record.reworks > 0 && `補做 ${record.reworks} 次`].filter(Boolean).join('，')
  return [
    `合作 ${record.cases.length} 案，做過 ${record.jobs} 次。`,
    `${dateFacts(record)}。`,
    `${quality || (shared > 0 ? '沒有補做' : '沒有缺失，也沒有補做')}。`,
    shared > 0 ? `有 ${shared} 案同工種不只一位師傅，缺失分不出是誰的，沒算進來。` : '',
  ].filter(Boolean)
}

export function jobLine(job: CrewJobRecord, today: string): string {
  const dates = { kept: '照日期做完', asked: '請求改期', '': '' }[job.dates]
  return [job.trade, pastDayRange(job.startsOn, job.endsOn, today), dates, !job.reported && '沒回報完工'].filter(Boolean).join('・')
}

function casePay(jobs: CrewJobRecord[]): string {
  const agreed = jobs.reduce((sum, job) => sum + (job.agreedPay ?? 0), 0)
  const byDay = jobs.filter(({ dayRate }) => dayRate !== null)
  const workerDays = byDay.reduce((sum, job) => sum + job.workerDays, 0)
  const labor = byDay.reduce((sum, job) => sum + (job.dayRate ?? 0) * job.workerDays, 0)
  return [
    agreed > 0 && `議定 ${unbrokenMoney(agreed)}`,
    workerDays > 0 && `點工 ${workerDays} 工 ${unbrokenMoney(labor)}`,
    workerDays === 0 && byDay.length > 0 && `點工每工 ${unbrokenMoney(byDay[0].dayRate ?? 0)}`,
  ].filter(Boolean).join('、')
}

export function caseLine(done: CrewCaseRecord): string {
  const reworks = done.jobs.filter(({ rework }) => rework).length
  return [defectFacts(done), reworks > 0 && `補做 ${reworks} 次`, casePay(done.jobs)].filter(Boolean).join('・')
}

function keyFact({ jobs, kept, asked, reworks, failedRechecks }: CrewTrack): string {
  if (failedRechecks > 0) {
    return `${failedRechecks} 項缺失複驗沒過`
  }
  if (reworks > 0) {
    return `補做 ${reworks} 次`
  }
  if (asked > 0) {
    return `${asked} 次請求改期`
  }
  return kept === jobs ? '都照日期做完' : ''
}

export function crewGlance(track: CrewTrack | undefined): string {
  if (!track) {
    return ''
  }
  const facts = [`做過 ${track.jobs} 次`, keyFact(track)].filter(Boolean).join('，')
  return track.lastMemo ? `${facts}・「${track.lastMemo}」` : facts
}

export function crewOptionText(contact: CrewContact): string {
  return [contact.name, contact.trades.join('、'), contact.track?.lastMemo || contact.phone].filter(Boolean).join('・')
}
