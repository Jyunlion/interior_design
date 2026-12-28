import { describe, expect, it } from 'vitest'
import { workTimes, workTimesLine } from './workTimes.ts'

const mondayToSaturday = { offWeekdays: [0], offDates: [{ date: '2027-01-01', reason: '元旦' }] }
const weekdays = { ...mondayToSaturday, offWeekdays: [0, 6] }

describe('紙上的施工時間只說一次哪幾天', () => {
  it.each([
    ['09:00–17:00', '09:00–17:00'],
    ['平日 09:00–17:00', '09:00–17:00'],
    ['週一至週五 09:00-17:00', '09:00-17:00'],
    ['星期一到五：9 點到 5 點', '9 點到 5 點'],
    ['週一～週六 08:30–17:30，12:00–13:30 禁止敲打', '08:30–17:30，12:00–13:30 禁止敲打'],
    ['09:00–17:00（假日不施工）', '09:00–17:00'],
    ['平日 09:00–17:00，週六、日及國定假日不得施工', '09:00–17:00'],
    ['上午 9 點到下午 5 點，假日不施工', '上午 9 點到下午 5 點'],
    ['每日 09:00–12:00、13:00–17:00', '09:00–12:00、13:00–17:00'],
    ['平日', ''],
    ['09:00–17:00（平日）', '09:00–17:00'],
    ['平日及週六 09:00–17:00', '09:00–17:00'],
    ['平日 09:00–17:00，週六禁止敲打', '09:00–17:00，週六禁止敲打'],
  ])('「%s」只留幾點', (text, hours) => {
    expect(workTimes(mondayToSaturday, text)).toMatchObject({ days: '週一～週六', hours, closed: '週日、國定假日' })
  })

  it('不同天不同時間時照原本寫的，不再另外寫一次哪幾天', () => {
    const times = workTimes(mondayToSaturday, '平日 09:00–17:00，週六 09:00–12:00，假日不施工')
    expect(times).toEqual({ days: '', hours: '平日 09:00–17:00，週六 09:00–12:00', closed: '週日、國定假日', saidDays: '' })
    expect(workTimesLine(times)).toBe('平日 09:00–17:00，週六 09:00–12:00')
  })

  it('寫的日子和施工日對不上時說得出來', () => {
    expect(workTimes(mondayToSaturday, '平日 09:00–17:00').saidDays).toBe('週一～週五')
    expect(workTimes(weekdays, '平日 09:00–17:00').saidDays).toBe('')
    expect(workTimes(weekdays, '週一至週六 09:00–17:00').saidDays).toBe('週一～週六')
    expect(workTimes(mondayToSaturday, '週一、三、五 09:00–17:00').saidDays).toBe('週一、三、五')
  })
})
