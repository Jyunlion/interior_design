import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AppointmentReminder, CrewAssignment, CrewReminder, SiteLog, SiteVisit, WrapUpAgreement, WrapUpCrewFix, WrapUpDelivery } from '../api/types.ts'
import { newQuickDraft } from './quickDrafts.ts'
import { monthDay } from './dateText.ts'
import { fixesAwaited, tomorrowPlan, wrapUpConclusion, wrapUpItems, type WrapUpSources } from './wrapUp.ts'
import { wrapUpTime } from './wrapUpPath.ts'
import { loadSkips, skip, unskip } from './wrapUpSkips.ts'

const today = '2026-12-26'
const tomorrow = '2026-12-27'

const crew = (extra: Partial<CrewReminder> = {}) =>
  ({ id: 5, caseId: 1, caseName: '王宅', caseAddress: '中山路 1 號', trade: '水電', crewName: '阿明', crewPhone: '', startsOn: tomorrow, endsOn: tomorrow, sundayWork: true, confirmedAt: null, reschedule: null, shareToken: 't', work: [], ...extra }) as unknown as CrewReminder

const meeting = (extra: Partial<AppointmentReminder> = {}) =>
  ({ id: 9, caseId: 2, caseName: '林宅', caseAddress: '林宅地址', startsOn: tomorrow, startsAt: '10:00', title: '選材', place: '建材行', agreed: false, reply: null, clientName: '林小姐', clientPhone: '', progressToken: 't', ...extra }) as AppointmentReminder

const siteLog = (extra: Partial<SiteLog> = {}): SiteLog => ({ id: 3, caseId: 1, logDate: today, summary: '配管完成', concealedWork: false, photoIds: [], createdAt: '', ...extra })

const agreement = (extra: Partial<WrapUpAgreement> = {}) =>
  ({ id: 7, kind: 'date', text: '改成週三進場', crewName: '阿昌', toldAt: null, datesSettled: false, visit: { id: 5, caseId: 1, caseName: '王宅', trade: '木作', startsOn: '2026-12-29', endsOn: '2026-12-30' }, ...extra }) as unknown as WrapUpAgreement

const delivery = { id: 4, caseId: 1, caseName: '王宅', item: '地磚', vendor: '大同' } as WrapUpDelivery

const siteVisit = (extra: Partial<SiteVisit> = {}) =>
  ({ caseName: '王宅', day: today, crews: [], photos: [], spots: [], defects: [], issues: [], measures: [], items: [], todos: [{ id: 1, title: '帶鑰匙', dueOn: today, done: true }, { id: 2, title: '量門寬', dueOn: today, done: false }], ...extra }) as unknown as SiteVisit

function sources(extra: Partial<WrapUpSources> = {}, wrapUp: Partial<WrapUpSources['wrapUp']> = {}): WrapUpSources {
  return { wrapUp: { day: today, sites: [], agreements: [], deliveries: [], missingDrawings: [], unseenChanges: [], payNotices: [], leaves: null, ...wrapUp }, reminders: { crews: [], appointments: [] }, schedule: [], visits: [], drafts: [], reminded: [], ...extra }
}

const keys = (of: WrapUpSources, skips: string[] = []) => wrapUpItems(of, skips).map(({ key }) => key)

const onSiteToday = { ...crew(), startsOn: today, endsOn: today } as unknown as CrewAssignment

afterEach(() => localStorage.clear())

describe('今天還沒收的事', () => {
  it('會影響明天的排在前面', () => {
    const all = sources({ reminders: { crews: [crew()], appointments: [meeting()] }, visits: [{ caseId: 1, visit: siteVisit(), ticks: {} }], schedule: [onSiteToday] }, { agreements: [agreement()], deliveries: [delivery] })
    expect(wrapUpItems(all, []).map(({ kind }) => kind)).toEqual(['crew', 'appointment', 'visit', 'agreement', 'log', 'delivery'])
  })

  it('說過要改時間的約不用提醒，也不算明天的行程', () => {
    const moving = meeting({ moving: true })
    expect(keys(sources({ reminders: { crews: [], appointments: [moving] } }))).toEqual([])
    expect(tomorrowPlan([moving], [], tomorrow)).toEqual({ day: tomorrow, first: null, others: [] })
  })

  it('點工或今天完工的師傅離開前沒人確認才列，一案一列', () => {
    const visit = (extra: Partial<CrewAssignment>) => ({ ...onSiteToday, caseId: 1, trade: '泥作', crewName: '阿德', doneAt: null, dayRate: 2800, laborDays: [], ...extra }) as CrewAssignment
    const rows = (schedule: CrewAssignment[], leaves: WrapUpSources['wrapUp']['leaves']) => wrapUpItems(sources({ schedule }, { leaves }), []).filter(({ kind }) => kind === 'leave').map(({ key, title, detail }) => [key, title, detail])
    const crews = [visit({}), visit({ id: 6, trade: '木作', crewName: '老林', dayRate: undefined })]
    const at = '2026-12-26T09:20:00Z'
    expect(rows(crews, [])).toEqual([['leave-1', '王宅離開前沒人確認', '水、電、門、垃圾・今天泥作 阿德在場']])
    expect(rows(crews, [{ caseId: 1, crew: '泥作 阿德', at, last: false }])).toEqual([['leave-1', '王宅沒人說門鎖了', '泥作 阿德 17:20 說都好了，那時還有人在']])
    expect(rows(crews, [{ caseId: 1, crew: '泥作 阿德', at, last: true }])).toEqual([])
    expect(rows(crews, null)).toEqual([])
    expect(rows([crews[1]], [])).toEqual([])
    expect(rows([visit({ dayRate: undefined, doneAt: at })], [])).toHaveLength(1)
    expect(rows([visit({ offDays: [{ date: today, reason: '週日' }] })], [])).toEqual([])
  })

  it('明天進場的師傅缺的圖一案一列、不能略過，還沒看過的修改略過後不說收完了', () => {
    const missing = { caseId: 1, caseName: '王宅', trades: ['水電', '木作'], names: ['水電開關插座圖', '木作立面圖'] }
    const change = { caseId: 1, caseName: '王宅', assignmentId: 5, trade: '水電', crewName: '阿明', drawings: ['配電圖 第 2 版'], sections: ['outlets' as const] }
    const all = sources({}, { missingDrawings: [missing], unseenChanges: [change] })
    const items = wrapUpItems(all, [])
    expect(items.map(({ title, detail, forTomorrow, skipLabel }) => [title, detail, forTomorrow, skipLabel])).toEqual([
      ['還沒有圖：水電開關插座圖、木作立面圖', '明天水電、木作進場 王宅', true, ''],
      ['水電 阿明還沒看過修改', '配電圖 第 2 版、開關插座・明天進場 王宅', true, '今天先略過'],
    ])
    expect(keys({ ...all, reminded: ['changes-5'] })).toEqual(['drawings-1'])
    expect(wrapUpConclusion([items[1]])).toBe('明天還有 1 組師傅沒看過修改')
    expect(wrapUpConclusion([])).toBe('今天都收好了')
  })

  it('請師傅回來改的：還沒傳、說改好了、傳過了明天就要用的要處理，其他只列出在等誰', () => {
    const fix = (issueId: number, extra: Partial<WrapUpCrewFix>): WrapUpCrewFix => ({ issueId, assignmentId: 12, trade: '水電', crewName: '老陳', forTrade: '木作', state: 'waiting', caseId: 1, caseName: '王宅', description: '出線盒歪了', hasPhotos: true, ...extra })
    const all = sources({}, { crewFixes: [fix(1, { state: 'unsent' }), fix(2, { state: 'reported' }), fix(3, { sentOn: '2026-12-25', neededOn: tomorrow }), fix(4, { sentOn: today, neededOn: tomorrow }), fix(5, { sentOn: '2026-12-20', neededOn: '2026-12-30' })] })
    const items = wrapUpItems(all, [])
    expect(items.map(({ title, detail }) => [title, detail])).toEqual([
      ['請水電 老陳回來改，還沒傳', '王宅・出線盒歪了'],
      ['水電 老陳說改好了，還沒看', '王宅・出線盒歪了'],
      ['等水電 老陳回來改', '木作明天進場・王宅・出線盒歪了'],
    ])
    expect(fixesAwaited(all.wrapUp).map(({ issueId }) => issueId)).toEqual([4, 5])
    expect(wrapUpConclusion([items[2]])).toBe('還有 1 件等師傅回來改')
  })

  it('付了款還沒通知的師傅，略過後照實說還沒通知', () => {
    const item = (expenseId: number, caseId: number, caseName: string, caseArchived?: boolean) => ({ expenseId, caseId, caseName, caseArchived, payee: '阿明', trade: '水電', amount: 1000, spentOn: today, paidOn: today, note: '' })
    const wired = { name: '阿明', paidOn: today, total: 2000, items: [item(31, 1, '王宅'), item(32, 2, '林宅', true)] }
    const cash = { name: '阿昌', paidOn: today, total: 1000, byCash: true, items: [item(33, 2, '林宅', true)] }
    const items = wrapUpItems(sources({}, { payNotices: [wired, cash] }), [])
    expect(items.map(({ key, title, detail }) => [key, title, detail])).toEqual([
      ['paid-31-32', '阿明 NT$ 2,000', `${monthDay(today)} 轉好了，還沒通知・2 案（1 案已封存）・水電・2 筆`],
      ['paid-33', '阿昌 NT$ 1,000', `${monthDay(today)} 付現金，還沒通知・林宅（已封存）・水電`],
    ])
    const change = { caseId: 1, caseName: '王宅', assignmentId: 5, trade: '水電', crewName: '阿明', drawings: ['配電圖'], sections: [] }
    expect(wrapUpConclusion(items)).toBe('還有 2 位師傅沒通知付款')
    expect(wrapUpConclusion([...wrapUpItems(sources({}, { unseenChanges: [change] }), []), items[0]])).toBe('明天還有 1 組師傅沒看過修改，還有 1 位師傅沒通知付款')
  })

  it('答應過、提醒過的不再列，想改期的還要回覆', () => {
    const answered = crew({ confirmedAt: '2026-12-26T01:00:00Z' })
    const moved = crew({ id: 6, confirmedAt: '2026-12-26T01:00:00Z', reschedule: { startsOn: '2026-12-29', endsOn: '2026-12-29' } as CrewReminder['reschedule'] })
    expect(wrapUpItems(sources({ reminders: { crews: [answered, moved], appointments: [meeting({ agreed: true })] } }), []).map(({ title, detail }) => `${title}：${detail}`)).toEqual(['水電 阿明：明天進場 王宅・想改到 12/29（二）'])
    const [waiting] = keys(sources({ reminders: { crews: [], appointments: [meeting()] } }))
    expect(keys(sources({ reminders: { crews: [], appointments: [meeting()] }, reminded: [waiting] }))).toEqual([])
  })

  it('到場清單勾了一半才列，全部沒勾、全部勾完、封存和範例案件都不列', () => {
    const half = { caseId: 1, visit: siteVisit(), ticks: {} }
    expect(wrapUpItems(sources({ visits: [half] }), [])).toMatchObject([{ key: 'visit-1', title: '到場清單還差 1 件', detail: '王宅・量門寬', to: '/cases/1/site-visit' }])
    const allDone = siteVisit({ todos: siteVisit().todos.map((todo) => ({ ...todo, done: true })) })
    const untouched = siteVisit({ todos: siteVisit().todos.map((todo) => ({ ...todo, done: false })) })
    for (const visit of [allDone, untouched, siteVisit({ archived: true }), siteVisit({ sample: true })]) {
      expect(keys(sources({ visits: [{ ...half, visit }] }))).toEqual([])
    }
  })

  it('有工班在場沒寫日誌、照片沒進日誌、只有照片沒說明，一案一列', () => {
    const rows = (extra: Partial<WrapUpSources>, wrapUp: Partial<WrapUpSources['wrapUp']>) => wrapUpItems(sources(extra, wrapUp), []).map(({ title, detail, skipLabel }) => [title, detail, skipLabel])
    const site = { caseId: 1, caseName: '王宅', log: null, photoIds: [1, 2] }
    expect(rows({ schedule: [onSiteToday] }, { sites: [site] })).toEqual([['王宅', '還沒寫日誌・水電（阿明）在場・今天拍了 2 張', '今天不用寫日誌']])
    expect(rows({}, { sites: [{ ...site, log: siteLog() }] })).toEqual([['王宅', '日誌寫好了，2 張照片還沒放進去', '這樣就好']])
    expect(rows({}, { sites: [{ ...site, photoIds: [], log: siteLog({ summary: '現場照片', photoIds: [8] }) }] })).toEqual([['王宅', '日誌只有 1 張照片，還沒寫說明', '這樣就好']])
    expect(rows({ schedule: [onSiteToday] }, { sites: [{ ...site, photoIds: [], log: siteLog() }] })).toEqual([])
  })

  it('日誌寫到一半存在手機上，只列那份草稿', () => {
    const draft = { ...newQuickDraft('log', { id: 1, name: '王宅' }, today), day: today }
    expect(keys(sources({ schedule: [onSiteToday], drafts: [draft] }))).toEqual([`draft-${draft.id}`])
  })

  it('電話講好的日期，傳了 LINE 還要確認排程；明天就進場的排前面', () => {
    const rows = (extra: Partial<WrapUpAgreement>, skips: string[] = []) => wrapUpItems(sources({}, { agreements: [agreement(extra)] }), skips)
    expect(rows({})).toMatchObject([{ needsLine: true, needsDates: true, forTomorrow: false }])
    expect(rows({ toldAt: '2026-12-26T03:00:00Z' })).toMatchObject([{ needsLine: false, needsDates: true }])
    expect(rows({ toldAt: '2026-12-26T03:00:00Z' }, ['dates-7'])).toEqual([])
    expect(rows({ toldAt: '2026-12-26T03:00:00Z', datesSettled: true })).toEqual([])
    expect(rows({ visit: { ...agreement().visit!, startsOn: tomorrow } })).toMatchObject([{ forTomorrow: true }])
  })
})

describe('明天第一件事', () => {
  it('最早的約在前，沒寫地點就用案件地址，再來是進場的工班', () => {
    const plan = tomorrowPlan([meeting({ id: 1, startsAt: '14:00' }), meeting({ place: '' })], [crew()], tomorrow)
    expect(plan.first).toMatchObject({ time: '10:00', what: '林宅・選材', place: '林宅地址' })
    expect(plan.others.map(({ text }) => text)).toEqual(['14:00 林宅・選材', '王宅・水電 阿明進場'])
  })

  it('什麼都沒排', () => {
    expect(tomorrowPlan([], [], tomorrow)).toEqual({ day: tomorrow, first: null, others: [] })
  })
})

describe('今天略過的', () => {
  it('只留當天，可以拿回來', () => {
    skip(today, 'log-1')
    skip(today, 'visit-2')
    unskip(today, 'visit-2')
    expect(loadSkips(today)).toEqual(['log-1'])
    expect(loadSkips(tomorrow)).toEqual([])
  })

  it('壞掉的內容當作沒略過', () => {
    localStorage.setItem('wrapUpSkips', '{"day":"2026-12-26","keys":[3]}')
    expect(loadSkips(today)).toEqual([])
  })
})

it.each([
  ['2026-12-26T07:59:00Z', false],
  ['2026-12-26T08:00:00Z', true],
  ['2026-12-26T15:59:00Z', true],
  ['2026-12-26T16:00:00Z', false],
])('台北時間下午四點到半夜才出現入口：%s', (now, shown) => {
  vi.useRealTimers()
  expect(wrapUpTime(new Date(now))).toBe(shown)
})
