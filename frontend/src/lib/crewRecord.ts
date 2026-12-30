import type { CrewCaseRecord, CrewJobRecord, CrewRecord, CrewTrack } from '../api/types.ts'
import { pastDayRange } from './crews.ts'
import { unbrokenMoney } from './format.ts'

export const maxCrewMemo = 60

export type JobMark = 'onTime' | 'late' | 'moved' | 'rework' | 'unknown'

export const jobMarks: Record<JobMark, { sign: string; name: string }> = {
  onTime: { sign: '✓', name: '準時' },
  late: { sign: '!', name: '較晚回報' },
  moved: { sign: '→', name: '請求改期' },
  rework: { sign: '↺', name: '補做' },
  unknown: { sign: '?', name: '沒回報完工' },
}

export function jobMark({ rework, dates, reported }: CrewJobRecord): JobMark {
  if (rework) {
    return 'rework'
  }
  if (dates === 'asked') {
    return 'moved'
  }
  if (dates === 'kept') {
    return 'onTime'
  }
  return reported ? 'late' : 'unknown'
}

export type JobDot = { job: CrewJobRecord; done: CrewCaseRecord; mark: JobMark }

export function jobDots({ cases }: CrewRecord): JobDot[] {
  return cases.flatMap((done) => done.jobs.map((job) => ({ job, done, mark: jobMark(job) }))).sort((a, b) => b.job.startsOn.localeCompare(a.job.startsOn) || b.job.id - a.job.id)
}

export function markCounts(dots: JobDot[]): { mark: JobMark; count: number }[] {
  return (Object.keys(jobMarks) as JobMark[]).map((mark) => ({ mark, count: dots.filter((dot) => dot.mark === mark).length })).filter(({ count }) => count > 0)
}

function defectFacts({ defects, failedRechecks }: Pick<CrewTrack, 'defects' | 'failedRechecks'>): string {
  if (defects === 0) {
    return ''
  }
  return failedRechecks > 0 ? `缺失 ${defects} 項，${failedRechecks} 項複驗沒過` : `缺失 ${defects} 項`
}

export function recordTotal(record: CrewRecord): string {
  return [`合作 ${record.cases.length} 案，做過 ${record.jobs} 次`, defectFacts(record)].filter(Boolean).join('，')
}

export function jobLine(job: CrewJobRecord, today: string): string {
  const dates = { kept: '照日期做完', asked: '請求改期', '': job.reported && '較晚回報完工' }[job.dates]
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
  return [done.defectsShared ? '同工種不只一位師傅，缺失分不出是誰的' : defectFacts(done), reworks > 0 && `補做 ${reworks} 次`, casePay(done.jobs)].filter(Boolean).join('・')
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
