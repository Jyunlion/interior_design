import { describe, expect, it } from 'vitest'
import type { CaseCrewAssignment, CrewCabinetLine, CrewContentChange, CrewDrawingStatus } from '../api/types.ts'
import { changeSections, doneChangeReworkNote, changesSeenText, crewNewsMessage, crewNewsTitle, newsAfterSaving, standardChanges, unseenChangeText } from './crewChanges.ts'

const dates = { startsOn: '2026-12-22', endsOn: '2026-12-22' }
const oldDates = { startsOn: '2026-12-28', endsOn: '2026-12-28' }
const outlet = { id: 1, space: '客廳', kind: '雙插', quantity: 2, heightCm: 30, purpose: '', note: '' }
const standards = { before: ['留縫 2 mm', '先排磚'], after: ['留縫 3 mm', '先排磚'] }
const outlets = { before: [outlet], after: [{ ...outlet, quantity: 3 }] }
const drawing = { groupId: 1, documentId: 2, title: '配電圖', version: 2, changes: [{ version: 2, updatedAt: '', note: '插座右移' }], state: 'waiting' } as unknown as CrewDrawingStatus
const crew = { id: 4, caseName: '林宅', trade: '水電', crewName: '阿明', ...dates, doneAt: null, datesSeenAt: '2026-12-01T00:00:00Z' } as CaseCrewAssignment

describe('doneChangeReworkNote', () => {
  it('stays within the limit and points to the link for the rest', () => {
    const standards = { before: ['甲'.repeat(20), '乙'.repeat(20), '丙'.repeat(20)], after: ['子'.repeat(20)] }
    expect(doneChangeReworkNote({ standards }, 300)).toContain(`拿掉「${'丙'.repeat(20)}」`)
    const short = doneChangeReworkNote({ standards }, 80)
    expect(short.length).toBeLessThanOrEqual(80)
    expect(short).toContain('・其他修改請看連結')
  })
})

describe('standardChanges', () => {
  it('pairs a reworded line with the old one wherever it ended up in the list', () => {
    expect(standardChanges({ before: ['插座離地 30 公分', '管線走牆', '先放樣'], after: ['先放樣', '完工清潔', '插座離地 45 公分'] })).toEqual(['「插座離地 30 公分」改成「插座離地 45 公分」', '新增「完工清潔」', '拿掉「管線走牆」'])
  })
})

describe('changeSections', () => {
  it('counts a list that is new or gone instead of repeating every line', () => {
    const four = ['一', '二', '三', '四']
    const lines = (change: CrewContentChange) => changeSections(change).flatMap((section) => section.lines)
    expect(lines({ standards: { before: [], after: four } })).toEqual(['新增 4 條'])
    expect(lines({ standards: { before: four, after: [] } })).toEqual(['4 條全部拿掉'])
    expect(lines({ standards: { before: [], after: ['一'] }, note: { before: '', after: '先斷電' } })).toEqual(['新增「一」', '新增「先斷電」'])
  })
})

describe('places changed on a drawing', () => {
  const pins: CrewContentChange['pins'] = [{ change: 'added', pinId: 4, kind: 'outlet', number: 4, space: '客廳', title: '雙插', groupId: 1, documentId: 2, drawing: '平面配置圖' }]

  it('are part of what the designer tells the crew', () => {
    const assignment = { ...crew, contentChange: { pins } }
    expect(unseenChangeText(assignment)).toBe('改了圖上位置，師傅還沒看過')
    const message = crewNewsMessage({ assignment }, 'https://x.test/s/a')
    expect(message).toContain('・圖上位置：平面配置圖新增 1 個插座位置：4 號 客廳 雙插')
    expect(message).toContain('開關插座要等業主確認後再開槽')
  })
})

describe('unseenChangeText', () => {
  it('names everything the crew has not seen in one line', () => {
    expect(unseenChangeText({ ...crew, contentChange: { standards, outlets } })).toBe('改了施工要求、開關插座，師傅還沒看過')
    expect(unseenChangeText({ ...crew, contentChange: { standards }, drawingUpdates: [drawing] }, true)).toBe('改了施工要求、圖面，師傅還沒看過')
    expect(unseenChangeText({ ...crew, dateChange: oldDates, datesSeenAt: null, contentChange: { standards } })).toBe('日期改成 12/22，也改了施工要求，師傅還沒看過')
  })

  it('leaves dates alone and drawings listed elsewhere to their own line', () => {
    expect(unseenChangeText({ ...crew, dateChange: oldDates, datesSeenAt: null })).toBe('')
    expect(unseenChangeText({ ...crew, drawingUpdates: [drawing] }, true)).toBe('')
    expect(unseenChangeText({ ...crew, drawingUpdates: [drawing] })).toBe('改了圖面，師傅還沒看過')
  })
})

describe('changesSeenText', () => {
  it('says when the crew saw the latest change, not while something is unseen or after the work is done', () => {
    const seen = { contentSeenAt: '2026-12-10T06:05:00Z', doneAt: null }
    expect(changesSeenText(seen)).toBe('師傅 12/10 14:05 看過修改的內容')
    expect(changesSeenText({ ...seen, contentChange: { standards } })).toBe('')
    expect(changesSeenText({ ...seen, doneAt: '2026-12-11T06:05:00Z' })).toBe('')
  })
})

describe('crewNewsMessage', () => {
  it('tells old and new dates, what else changed and the link in three lines', () => {
    const news = { assignment: { ...crew, contentChange: { standards, note: { before: '', after: '先配廚房' }, outlets }, drawingUpdates: [drawing] }, before: oldDates }
    expect(crewNewsTitle(news)).toBe('日期、施工要求、設計師交代、開關插座、圖面改了，告訴師傅')
    expect(crewNewsMessage(news, 'L').split('\n')).toEqual([
      '阿明師傅您好，「林宅」水電工程進場日期改了：原本 12/28（一），改成 12/22（二）。',
      '也改了施工要求、設計師交代、開關插座、圖面，舊圖請不要再照著做。',
      '麻煩按連結重新確認：L',
    ])
  })

  it('keeps one line on what matters most that day beside a changed date', () => {
    const coverHolds = [{ trade: '水電', names: ['管線'] }] as CaseCrewAssignment['coverHolds']
    const second = (patch: Partial<CaseCrewAssignment>) => crewNewsMessage({ assignment: { ...crew, ...patch }, before: oldDates }, 'L').split('\n').slice(1, -1)
    expect(second({})).toEqual([])
    expect(second({ coverHolds })).toEqual(['先別蓋上去，等我通知。水電還沒拍照：管線'])
    expect(second({ coverHolds, contentChange: { standards }, drawingUpdates: [drawing] })).toEqual(['也改了施工要求、圖面。先別蓋上去，等我通知。水電還沒拍照：管線'])
    expect(second({ contentChange: { outlets } })).toEqual(['也改了開關插座，等業主確認後再開槽。'])
    expect(second({ contentChange: { standards } })).toEqual(['也改了施工要求。'])
  })

  it('lists every change when the date stays', () => {
    const { assignment } = { assignment: { ...crew, contentChange: { standards, note: { before: '', after: '先配廚房' }, outlets }, drawingUpdates: [drawing] } }
    expect(crewNewsMessage({ assignment }, 'L').split('\n')).toEqual([
      '阿明師傅您好，「林宅」水電工程有修改，麻煩看一下：',
      '・圖面：配電圖 第 2 版（插座右移）',
      '・施工要求：「留縫 2 mm」改成「留縫 3 mm」',
      '・設計師交代：「先配廚房」',
      '・開關插座：「客廳：雙插」數量 2 改成 3',
      '手機裡存的舊圖請不要再照著做。',
      '開關插座要等業主確認後再開槽，有沒有確認請看連結。',
      '請按連結看最新的內容：L',
      '有問題再跟我說，謝謝！',
    ])
  })

  it('keeps the short text when only the date changed, and a long list readable', () => {
    expect(crewNewsMessage({ assignment: { ...crew, agreedPay: 65000 }, before: oldDates }, 'L', true)).toContain('\n工錢：NT$ 65,000，沒問題請在連結按「工錢我同意」')
    expect(crewNewsMessage({ assignment: crew, before: oldDates }, 'L')).toContain('進場日期改了：原本 12/28（一），改成 12/22（二）。\n麻煩按連結重新確認：L')
    const many = Array.from({ length: 10 }, (_, index) => ({ ...outlet, id: index, kind: `插座${index}` }))
    const text = crewNewsMessage({ assignment: { ...crew, contentChange: { outlets: { before: many, after: many.map((line) => ({ ...line, quantity: 5 })) } } } }, 'L')
    expect(text.match(/^・/gm)).toHaveLength(9)
    expect(text).toContain('・還有 2 項，連結裡都有列')
  })
})

describe('newsAfterSaving', () => {
  const saved = { ...crew, contentChange: { standards }, shareToken: 'tok' }

  it('offers the text for what this save changed', () => {
    expect(newsAfterSaving(crew, saved)).toMatchObject({ token: 'tok', before: undefined, assignment: { contentChange: { standards } } })
    expect(newsAfterSaving({ ...crew, drawingUpdates: [drawing] }, saved)?.assignment.drawingUpdates).toEqual([drawing])
    expect(newsAfterSaving({ ...crew, ...oldDates }, { ...crew, dateChange: oldDates, shareToken: 'tok' })?.before).toEqual(oldDates)
    expect(newsAfterSaving({ ...crew, ...oldDates }, { ...crew, shareToken: 'tok' })).toBeNull()
  })

  it('stays quiet without a link, for another crew, or when nothing the crew reads changed', () => {
    expect(newsAfterSaving(crew, { ...saved, shareToken: '' })).toBeNull()
    expect(newsAfterSaving({ ...crew, crewName: '阿土' }, { ...saved, shareToken: '' })).toBeNull()
    expect(newsAfterSaving({ ...crew, crewName: '阿土' }, saved)).not.toBeNull()
    expect(newsAfterSaving({ ...crew, contentChange: { standards } }, saved)).toBeNull()
    expect(newsAfterSaving({ ...crew, contentChange: { standards } }, { ...crew, shareToken: 'tok' })).toBeNull()
  })
})

describe('cabinet changes', () => {
  const cabinet = (id: number, kind: string) => ({ id, space: '玄關', name: `櫃${id}`, kind, form: '高櫃', widthCm: 100, depthCm: 40, heightCm: null, toCeiling: true, door: '', board: '', hardware: '', interior: '', note: '' }) as CrewCabinetLine
  const added = (kinds: string[]) => changeSections({ cabinets: { before: [], after: kinds.map((kind, index) => cabinet(index, kind)) } })[0].lines

  it('counts by maker when one crew hears about more than one kind', () => {
    expect(added(['木作', '木作', '木作', '木作'])).toEqual(['新增 4 座'])
    expect(added(['系統櫃', '系統櫃', '系統櫃', '廚具', '業主想加'])).toEqual(['新增 5 座（系統櫃 3、廚具 1、業主想加 1）'])
  })
})
