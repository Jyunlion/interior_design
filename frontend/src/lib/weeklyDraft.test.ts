import { describe, expect, it } from 'vitest'
import type { Appointment, ClientTodo, CrewAssignment, ProgressStage, SiteLog, WeeklyPhotoChoice } from '../api/types.ts'
import { draftPhotosOf, fitForStory, type WeekFacts, weeklyDraft, wordChoices } from './weeklyDraft.ts'

function log(id: number, logDate: string, summary: string, more: Partial<SiteLog> = {}): SiteLog {
  return { id, caseId: 1, logDate, summary, concealedWork: false, photoIds: [], createdAt: '', ...more }
}

function visit(id: number, trade: string, startsOn: string, endsOn: string): CrewAssignment {
  return { id, caseId: 1, caseName: '王宅', caseAddress: '', siteRules: '', trade, crewName: '', crewPhone: '', startsOn, endsOn, note: '', confirmedAt: null, confirmedBy: '', doneAt: null, doneBy: '', doneNote: '', unfinished: [], photoIds: [], reschedule: null, agreedPay: null, sundayWork: false, claimedPay: 0 }
}

const working: ProgressStage = { phase: 'working', current: [], next: [], percent: 40 }

function week(more: Partial<WeekFacts> = {}): WeekFacts {
  return { caseData: { finishOn: '2027-01-31', stage: working }, logs: [], assignments: [], todos: [], appointments: [], from: '2026-12-04', to: '2026-12-10', ...more }
}

describe('what was done', () => {
  it('tells the week in the words of the client', () => {
    const logs = [log(2, '2026-12-09', '浴室放樣；磁磚貼好一半'), log(1, '2026-12-05', '・拆除完成\n 清運 2 車 '), log(9, '2026-12-03', '上週的事'), log(3, '2026-12-08', '現況照片', { fromIntake: true }), log(4, '2026-12-08', '師傅又遲到', { onlyMe: true })]
    expect(weeklyDraft(week({ logs })).done).toBe('拆除完成\n清運 2 車\n浴室放樣（在現場畫出隔間和櫃子的位置）\n磁磚貼好一半')
  })

  it('keeps one line of every day before a second line of any day', () => {
    const logs = ['05', '06', '07'].map((day, index) => log(index + 1, `2026-12-${day}`, `${day} 甲。${day} 乙`))
    expect(weeklyDraft(week({ logs })).done.split('\n')).toEqual(['05 甲', '06 甲', '07 甲', '07 乙'])
  })

  it.each(['追加插座 3000 元', '請款第二期', '泥作師傅沒來', '櫃門刮傷要換', '主浴漏水', '磁磚貼錯，打掉重貼'])('never repeats money or blame: %s', (summary) => {
    expect(fitForStory(summary)).toBe(false)
    expect(weeklyDraft(week({ logs: [log(1, '2026-12-08', `牆面抹平。${summary}`)] })).done).toBe('牆面抹平')
  })

  it('keeps good news about the same things', () => {
    expect(fitForStory('試水 24 小時沒有漏水')).toBe(true)
  })

  it('tells stopped days without giving anyone the blame', () => {
    const logs = [log(1, '2026-12-07', '今日停工（天候）', { stopReason: 'weather' }), log(2, '2026-12-08', '業主改圖', { stopReason: 'client_change' }), log(3, '2026-12-09', '牆面抹平')]
    expect(weeklyDraft(week({ logs })).done).toBe('牆面抹平\n1 天因為天候沒有施工\n1 天沒有施工')
  })
})

describe('a week without site work', () => {
  const draftOf = (stage: ProgressStage | null, more: Partial<WeekFacts> = {}) => {
    const { done, progress, words } = weeklyDraft(week({ caseData: { stage }, ...more }))
    return { done, progress, words }
  }

  it('tells where the design is', () => {
    expect(draftOf({ phase: 'not_started', design: 'detailing', startsOn: '2027-01-05', current: [], next: [] })).toEqual({ done: '設計進行到「細部設計與選材」', progress: '預計 1/5 開工', words: '圖面多想一點，住進去就少改一點' })
  })

  it('speaks of the design, not of an idle site, before anything is planned', () => {
    const holiday = { offWeekdays: [], offDates: [{ date: '2026-12-15', reason: '補假' }] }
    expect(weeklyDraft(week({ caseData: { stage: null, designStage: { steps: [] }, workCalendar: holiday } }))).toMatchObject({ done: '', coming: '', words: '圖面多想一點，住進去就少改一點' })
  })

  it('tells that the start is being prepared', () => {
    expect(draftOf({ phase: 'not_started', design: 'signed', current: [], next: [] }).done).toBe('安排工班和材料，準備開工')
  })

  it('tells that everybody waits, with the next crew', () => {
    const facts = week({ caseData: { stage: { ...working, percent: undefined } }, assignments: [visit(1, '木作', '2026-12-28', '2027-01-05')] })
    expect(weeklyDraft(facts)).toMatchObject({ done: '工地沒有安排施工，等下一個工班進場', coming: '12/28（一） 木作進場，做天花板和木作櫃' })
  })

  it('tells that the site is closed for a holiday', () => {
    const offDates = Array.from({ length: 7 }, (_, index) => ({ date: `2027-02-0${index + 1}`, reason: '春節' }))
    const facts = week({ from: '2027-02-01', to: '2027-02-07', caseData: { stage: working, workCalendar: { offWeekdays: [], offDates } } })
    expect(weeklyDraft(facts)).toMatchObject({ done: '春節放假，工地休息', words: '工地休息，也祝您假期愉快' })
  })

  it('tells that the work waits for the acceptance', () => {
    expect(draftOf({ phase: 'finished', current: [], next: [] }).done).toBe('工程都做完了，準備驗收')
  })

  it('falls back on the schedule when nobody wrote a log', () => {
    expect(draftOf(working, { assignments: [visit(1, '油漆', '2026-12-08', '2026-12-12')] })).toMatchObject({ done: '油漆進行中', words: '牆面開始有顏色，光線走進來的感覺都不一樣了' })
  })
})

describe('what comes next', () => {
  it('joins the running work, new crews, agreed visits and holidays', () => {
    const appointment = { id: 1, caseId: 1, caseName: '', startsOn: '2026-12-15', startsAt: '10:00', title: '選材', place: '', note: '', agreed: true, reply: null, createdAt: '' } satisfies Appointment
    const facts = week({
      caseData: { stage: working, finishOn: '2027-01-31', workCalendar: { offWeekdays: [0], offDates: [{ date: '2026-12-17', reason: '補假' }] } },
      assignments: [visit(1, '水電', '2026-12-08', '2026-12-12'), visit(2, '木作', '2026-12-14', '2026-12-20'), visit(3, '油漆', '2026-12-30', '2027-01-04'), visit(4, '拆除', '2026-12-01', '2026-12-10')],
      appointments: [appointment],
    })
    expect(weeklyDraft(facts).coming).toBe('水電繼續做\n12/14（一） 木作進場，做天花板和木作櫃\n12/15（二） 10:00 選材\n12/17（四）補假，工地休息')
    expect(weeklyDraft(facts).progress).toBe('整體約完成 40%，預計 1/31（日）完工')
  })
})

describe('what the client needs to do', () => {
  const todos: ClientTodo[] = [
    { kind: 'payment', title: '第二期款', amount: 120000, dueOn: '2026-12-15', overdue: false },
    { kind: 'selections', title: '選材', count: 3, overdue: false },
    { kind: 'feedback', title: '回饋', overdue: false },
    { kind: 'task', title: '決定冷氣品牌', dueOn: '2026-12-12', overdue: false },
  ]

  it('uses the list of the progress page without money', () => {
    const { asks } = weeklyDraft(week({ todos }))
    expect(asks.split('\n')).toHaveLength(2)
    expect(asks).toContain('決定冷氣品牌，請於 12/12（六）前完成')
    expect(asks).toContain('3 項待選')
    expect(asks).not.toMatch(/第二期款|NT\$|120,000/)
  })

  it('counts what does not fit', () => {
    const many: ClientTodo[] = Array.from({ length: 7 }, (_, index) => ({ kind: 'task', id: index + 1, title: `事情 ${index + 1}`, overdue: false }))
    const lines = weeklyDraft(week({ todos: many })).asks.split('\n')
    expect(lines).toHaveLength(5)
    expect(lines.at(-1)).toBe('還有 3 項，進度頁都有列')
  })
})

describe('the sentence of the designer', () => {
  it('offers one for every trade of the week', () => {
    const facts = week({ assignments: [visit(1, '木作', '2026-12-08', '2026-12-12'), visit(2, '油漆', '2026-12-10', '2026-12-12')] })
    expect(wordChoices(facts)).toHaveLength(3)
    expect(new Set(wordChoices(facts)).size).toBe(3)
  })
})

describe('draftPhotosOf', () => {
  const [from, to] = ['2026-12-04', '2026-12-10']
  const choice = (photoId: number, takenOn: string, more: Partial<WeeklyPhotoChoice> = {}): WeeklyPhotoChoice => ({ photoId, takenOn, ...more })
  const picked = (choices: WeeklyPhotoChoice[], logs: SiteLog[] = []) => draftPhotosOf(choices, logs, from, to).map(({ photoId }) => photoId)

  it('opens with one same-angle pair and then goes day by day', () => {
    const choices = [choice(9, '2026-12-10'), choice(10, '2026-12-10'), choice(7, '2026-12-09', { spot: '客廳', beforePhotoId: 1, beforeTakenOn: '2026-11-01' }), choice(5, '2026-12-08'), choice(4, '2026-12-07'), choice(2, '2026-12-01')]
    expect(draftPhotosOf(choices, [], from, to)).toEqual([
      { photoId: 7, takenOn: '2026-12-09', caption: '客廳', beforePhotoId: 1, beforeTakenOn: '2026-11-01' },
      { photoId: 5, takenOn: '2026-12-08', caption: '' },
      { photoId: 9, takenOn: '2026-12-10', caption: '' },
    ])
  })

  it('fills up from one day when there is no other', () => {
    expect(picked([choice(9, '2026-12-10'), choice(10, '2026-12-10'), choice(11, '2026-12-10'), choice(12, '2026-12-10')])).toEqual([9, 10, 11])
  })

  it('takes the photos the designer kept first', () => {
    expect(picked([choice(9, '2026-12-10'), choice(10, '2026-12-10', { saved: true }), choice(3, '2026-12-05', { saved: true })])).toEqual([3, 9, 10])
  })

  it('leaves out photos of a log that tells of damage or money', () => {
    expect(picked([choice(9, '2026-12-10'), choice(8, '2026-12-09')], [log(1, '2026-12-10', '櫃門刮傷', { photoIds: [9] })])).toEqual([8])
    expect(picked([choice(2, '2026-12-01')])).toEqual([])
  })
})
