import { describe, expect, it } from 'vitest'
import type { FinishChange } from '../api/types.ts'
import { clientRowText, shiftClientMessage, type ShiftNews } from './shiftClientMessage.ts'
import { shiftReason, shiftWords } from './shiftWords.ts'
import { skippedText } from './skippedDays.ts'

const newYear = ['2027-02-04', '2027-02-05', '2027-02-06', '2027-02-08', '2027-02-09', '2027-02-10'].map((date, index) => ({ date, reason: ['小年夜', '除夕', '春節', '春節', '春節', '補假'][index] }))
const calendar = { offWeekdays: [0], offDates: [{ date: '2027-01-01', reason: '元旦' }, { date: '2027-02-28', reason: '和平紀念日' }, { date: '2027-03-01', reason: '和平紀念日補假' }, ...newYear] }
const dates = (startsOn: string, endsOn: string) => ({ startsOn, endsOn })

describe('skippedText', () => {
  it('names the holidays newly jumped over, joined with the Sundays between them', () => {
    expect(skippedText(calendar, dates('2027-01-28', '2027-02-02'), dates('2027-02-02', '2027-02-12'))).toBe('中間跳過過年 2/4～2/10')
    expect(skippedText(calendar, dates('2026-12-29', '2026-12-30'), dates('2026-12-31', '2027-01-02'))).toBe('中間跳過元旦 1/1')
    expect(skippedText(calendar, dates('2027-02-22', '2027-02-26'), dates('2027-02-25', '2027-03-03'))).toBe('中間跳過和平紀念日 2/28～3/1')
  })

  it('stays silent about Sundays and about days already inside the old dates', () => {
    expect(skippedText(calendar, dates('2027-01-07', '2027-01-08'), dates('2027-01-11', '2027-01-12'))).toBe('')
    expect(skippedText(calendar, dates('2027-01-28', '2027-02-12'), dates('2027-01-29', '2027-02-15'))).toBe('')
    expect(skippedText(undefined, dates('2027-01-28', '2027-02-02'), dates('2027-02-02', '2027-02-12'))).toBe('')
  })
})

describe('how a trade moved', () => {
  const words = (from: [string, string], to: [string, string], sundayWork?: boolean) => shiftWords(calendar, { from: dates(...from), to: dates(...to), sundayWork })

  it('says later or earlier when only the dates moved', () => {
    expect(words(['2027-01-07', '2027-01-08'], ['2027-01-11', '2027-01-12'])).toBe('晚 3 個工作天')
    expect(words(['2027-01-11', '2027-01-12'], ['2027-01-07', '2027-01-08'])).toBe('提早 3 個工作天')
    expect(words(['2027-02-02', '2027-02-03'], ['2027-02-03', '2027-02-11'])).toBe('晚 1 個工作天')
  })

  it('says more or fewer only when the number of working days changed', () => {
    expect(words(['2027-01-07', '2027-01-08'], ['2027-01-07', '2027-01-11'])).toBe('多 2 個工作天')
    expect(words(['2027-01-07', '2027-01-09'], ['2027-01-07', '2027-01-08'])).toBe('少 1 個工作天')
    expect(words(['2027-01-07', '2027-01-08'], ['2027-01-08', '2027-01-12'])).toBe('晚 1 個工作天、多 2 個工作天')
    expect(words(['2027-01-08', '2027-01-08'], ['2027-01-08', '2027-01-11'], true)).toBe('多 3 個工作天')
  })

  it('gives the reason with the trades that follow', () => {
    expect(shiftReason({ trade: '泥作', from: dates('2027-01-07', '2027-01-08'), to: dates('2027-01-11', '2027-01-12') }, calendar)).toBe('泥作晚 3 個工作天，後面的工種一起順延')
    expect(shiftReason({ trade: '泥作', from: dates('2027-01-10', '2027-01-11'), to: dates('2027-01-11', '2027-01-11') }, calendar)).toBe('泥作改日期，後面的工種一起順延')
  })
})

describe('the message to the client', () => {
  const news = (patch: Partial<ShiftNews> = {}): ShiftNews => ({
    caseData: { name: '信義住宅', clientName: '王先生', workCalendar: calendar, finishOn: '2027-03-12' },
    notice: { finishChange: null, appointments: [], reason: '泥作晚 2 個工作天，後面的工種一起順延' },
    assignments: [{ trade: '木作', startsOn: '2027-02-11', endsOn: '2027-02-20', doneAt: null }],
    todos: [],
    today: '2027-01-20',
    ...patch,
  })

  it('says why, that the finish date stays, and that nothing is needed', () => {
    expect(shiftClientMessage(news())).toBe('王先生您好，「信義住宅」的工班日期有調整：泥作晚 2 個工作天，後面的工種一起順延。\n預計完工日不變，還是 3/12（五）。\n您這邊不用另外做什麼。\n新的日期都在這裡：')
  })

  it('names the new finish date, the visit to arrange again and the next choice', () => {
    const finishChange = { fromOn: '2027-03-12', toOn: '2027-03-15', reason: '泥作多做兩天' } as FinishChange
    const appointment = { id: 1, title: '看木作', startsOn: '2027-02-03', startsAt: '14:00', now: { trade: '木作', startsOn: '2027-02-11', endsOn: '2027-02-20', working: false } }
    const message = shiftClientMessage(news({ notice: { finishChange, appointments: [appointment], reason: '' }, todos: [{ kind: 'selections', decisions: [{ location: '客浴', item: '地磚', by: '2027-01-28' }] }] }))
    expect(message).toContain('調整：泥作多做兩天。\n預計完工從 2027/3/12 改到 2027/3/15（晚 2 個工作天）。')
    expect(message).toContain('原本約 2/3（三） 14:00 的「看木作」要改時間，我再跟您約。\n麻煩您在 1/28（四）前選好「客浴・地磚」，才來得及訂貨。')
    expect(message).not.toContain('不用另外做什麼')
    expect(shiftClientMessage(news({ todos: [{ kind: 'selections', decisions: [{ location: '', item: '地磚', by: '2027-01-10' }] }] }))).toContain('「地磚」要先訂貨，麻煩您先選好。')
  })

  it('does not promise a finish date the schedule no longer meets', () => {
    const caseData = { ...news().caseData, finishOn: '2027-02-15' }
    expect(shiftClientMessage(news({ caseData }))).toContain('目前排到 2/20（六），比預計完工日 2/15（一）晚，完工日我確認後再跟您說。')
    expect(shiftClientMessage(news({ caseData: { ...caseData, finishOn: '' }, notice: { finishChange: null, appointments: [], reason: '' } }))).toBe('王先生您好，「信義住宅」的工班日期有調整。\n您這邊不用另外做什麼。\n新的日期都在這裡：')
  })

  it('sums the client up in the list, also for a notice kept before this existed', () => {
    expect(clientRowText({ finishChange: null, late: false })).toBe('完工日不變，可以順便說一聲')
    expect(clientRowText({ finishChange: null, late: true })).toBe('完工日可能會晚，先說一聲比較好')
    expect(clientRowText({ finishChange: null })).toBe('可以順便說一聲')
  })
})
