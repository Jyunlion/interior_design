import { describe, expect, it } from 'vitest'
import type { SharedPlan, SiteWallTrade, WorkCalendar } from '../api/types.ts'
import { wallTrade } from '../test/siteWall.ts'
import { doorOf } from '../test/spaces.ts'
import { airconOf } from '../test/spaces.ts'
import { barsOf, closedDays, comingVisits, offDaysAhead, openDays, openLists, pinLabels, placeOnPaper, scanUrl } from './siteWall.ts'

const calendar = (offWeekdays: number[], offDates: WorkCalendar['offDates'] = []): WorkCalendar => ({ offWeekdays, offDates })
const newYear = { date: '2027-01-01', reason: '元旦' }

describe('site wall', () => {
  it.each([
    [[], '每天', ''],
    [[0], '週一～週六', '週日'],
    [[0, 6], '週一～週五', '週六、日'],
    [[0, 3], '週一、二、四、五、六', '週三、日'],
    [[0, 1, 2, 3, 4, 5, 6], '', '週一～週日'],
  ])('names the open and closed days when %j are off', (off, open, closed) => {
    expect(openDays(calendar(off))).toBe(open)
    expect(closedDays(calendar(off))).toBe(closed)
  })

  it('names holidays only when the site closes for them', () => {
    expect(closedDays(calendar([0], [newYear]))).toBe('週日、國定假日')
    expect(closedDays(calendar([0], [{ date: '2027-01-08', reason: '不施工日' }]))).toBe('週日')
  })

  it('joins neighbouring days off with the same reason and counts the ones left out', () => {
    const festival = ['06', '07', '08'].map((day) => ({ date: `2027-02-${day}`, reason: '春節' }))
    const visits = [{ id: 1, startsOn: '2026-12-28', endsOn: '2027-03-31', done: false }]
    expect(offDaysAhead(calendar([], [newYear, ...festival, { date: '2027-02-20', reason: '不施工日' }]), visits, '2026-12-26')).toEqual({ days: ['1/1 元旦', '2/6～2/8 春節', '2/20'], more: 0 })
    const many = Array.from({ length: 10 }, (_, index) => ({ date: `2027-01-${String(index * 2 + 1).padStart(2, '0')}`, reason: '不施工日' }))
    expect(offDaysAhead(calendar([], many), visits, '2026-12-26').more).toBe(2)
  })

  it('lists the visits still to come by date', () => {
    const done = wallTrade('拆除', 1, '2026-12-01', '2026-12-02')
    done.visits[0].done = true
    expect(comingVisits([done, wallTrade('木作', 3, '2027-01-08', '2027-01-09'), wallTrade('水電', 2, '2027-01-02', '2027-01-03')]).map(({ trade }) => trade)).toEqual(['水電', '木作'])
  })

  it('places each bar along the whole schedule', () => {
    expect(barsOf([wallTrade('a', 1, '2027-01-01', '2027-01-05').visits[0], wallTrade('b', 2, '2027-01-06', '2027-01-10').visits[0]])).toEqual([
      { left: 0, width: 50 },
      { left: 50, width: 50 },
    ])
  })

  it('leaves the client out of the name on the paper', () => {
    expect(placeOnPaper({ name: '大安林宅', clientName: '林雅婷', address: '台北市大安區和平東路 1 號' })).not.toContain('林')
    expect(placeOnPaper({ name: '信義老屋翻新', clientName: '陳先生', address: '' })).toBe('信義老屋翻新')
  })

  it('points a trade code at its next visit', () => {
    expect(scanUrl('tok')).toMatch(/\/s\/tok$/)
    expect(scanUrl('tok', wallTrade('水電', 9, '2027-01-02', '2027-01-03'))).toMatch(/\/s\/tok\?v=9$/)
  })

  it('numbers pins by drawing only when there are several drawings', () => {
    const plan = (documentId: number, number: number) => ({ documentId, image: '', items: [], marks: [{ id: documentId, kind: 'outlet', itemId: 5, number, x: 0, y: 0 }] }) as unknown as SharedPlan
    expect(pinLabels([plan(1, 3)])('outlet', 5)).toBe('3')
    expect(pinLabels([plan(1, 3), plan(2, 4)])('outlet', 5)).toBe('1-3、2-4')
    expect(pinLabels([])('outlet', 5)).toBe('')
  })

  it('names a list that is still open, also when one door has no swing', () => {
    const settled = doorOf(1, '房間門', '往內推，鉸鏈在左')
    const doors = (...lines: SiteWallTrade['doors']) => openLists(wallTrade('木作', 1, '2026-12-28', '2026-12-30', { doors: lines }))
    expect(doors(settled)).toBe('')
    expect(doors(settled, { ...settled, id: 2, swing: '' })).toBe('室內門')
  })

  it('names the air conditioning as open while one of them has no size', () => {
    const settled = airconOf(1, '壁掛式', 3600)
    const aircons = (...lines: SiteWallTrade['aircons']) => openLists(wallTrade('空調', 1, '2026-12-28', '2026-12-30', { aircons: lines }))
    expect(aircons(settled)).toBe('')
    expect(aircons(settled, { ...settled, id: 2, coolingW: null })).toBe('冷氣')
  })
})
