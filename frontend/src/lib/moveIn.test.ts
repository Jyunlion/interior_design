import { describe, expect, it } from 'vitest'
import type { MoveInItem } from '../api/types.ts'
import { moveInBooking, moveInChange, moveInDay, moveInEarlier, moveInReason, moveInSummary } from './moveIn.ts'
import { moveInMessage } from './moveInMessage.ts'

const today = '2027-02-20'
const item = (patch: Partial<MoveInItem> = {}): MoveInItem => ({ key: 'internet', name: '網路裝機', why: '插座和牆面好了，才能牽線裝機。', on: '2027-03-15', ...patch })

describe('哪天可以搬進來', () => {
  it.each([
    ['推算的日期', item(), '大約 3/15（一）之後'],
    ['設計師安排的', item({ arranged: true }), '大約 3/15（一）'],
    ['還沒定', item({ on: undefined }), '日期還沒定'],
    ['已經可以', item({ on: today }), '現在可以了'],
    ['排程過了但設計師還沒確認做完', item({ on: '2027-02-18', unconfirmed: true }), '等設計師確認'],
  ])('%s', (_, given, text) => {
    expect(moveInDay(given, today)).toBe(text)
  })

  it('改晚、提早、變成還沒定都寫出原本的日期', () => {
    expect(moveInChange(item({ was: '2027-03-10' }), today)).toBe('晚了一點，原本說 3/10')
    expect(moveInChange(item({ was: '2027-03-20' }), today)).toBe('提早了，原本說 3/20')
    expect(moveInChange(item({ on: undefined, was: '2027-03-20' }), today)).toBe('原本說大約 3/20，現在要重新排')
    expect(moveInChange(item({ on: today, was: '2027-02-10' }), today)).toBe('')
    expect(moveInChange(item(), today)).toBe('')
  })

  it('理由先寫排到哪天，做完的工種不再提', () => {
    expect(moveInReason(item({ after: { trade: '油漆', endsOn: '2027-03-13' } }), today)).toBe('油漆排到 3/13（六）。插座和牆面好了，才能牽線裝機。')
    expect(moveInReason(item({ after: { trade: '油漆', endsOn: '2027-02-13' } }), today)).toBe('插座和牆面好了，才能牽線裝機。')
    expect(moveInReason(item({ byFinish: true, why: '' }), today)).toBe('預計 3/14（日）完工。')
  })

  it('提早提醒先約', () => {
    expect(moveInBooking(item({ bookBy: '2027-03-01' }), today)).toBe('3/1（一）前先約好')
    expect(moveInBooking(item({ bookBy: today }), today)).toBe('現在就可以先約')
    expect(moveInBooking(item(), today)).toBe('')
  })

  it('要先裝的家電照自備物品的日期', () => {
    expect(moveInEarlier(item({ earlier: [{ name: '洗碗機', by: '2027-03-02' }] }))).toBe('「洗碗機」不用等，3/2（二）前先送到工地。')
    expect(moveInEarlier(item())).toBe('')
  })

  it('一行先回答搬家，再說改晚了或可以先約什麼', () => {
    const moving = item({ key: 'moving', name: '搬家', on: '2027-04-01' })
    expect(moveInSummary([item({ bookBy: today }), moving], today)).toBe('大約 4/1（四）之後，可以先約網路裝機了')
    expect(moveInSummary([item({ bookBy: today }), { ...moving, was: '2027-03-25' }], today)).toBe('大約 4/1（四）之後，晚了一點，原本說 3/25')
    expect(moveInSummary([item({ on: undefined })], today)).toBe('日期還沒定')
    expect(moveInSummary([item()], today)).toBe('大約 3/15（一）之後')
  })

  it('LINE 訊息只列要給業主的，改過的寫原本日期', () => {
    const text = moveInMessage(
      { name: '林宅', clientName: '林小姐' },
      [
        item({ bookBy: '2027-03-01', was: '2027-03-10' }),
        { ...item({ key: 'cleaning', name: '細清', on: '2027-03-20', arranged: true }) },
        { ...item({ key: 'furniture', name: '家具進場' }), hidden: true },
        item({ key: 'moving', name: '搬家', on: undefined }),
      ],
      today,
    )
    expect(text).toBe(
      ['林小姐您好，「林宅」搬進來之前，這些事大約什麼時候可以做：', '・網路裝機：大約 3/15（一）之後（原本說 3/10），請在 3/1（一）前先約好', '・細清：大約 3/20（六），我會安排', '・搬家：日期還沒定，排好再跟您說', '日期是照目前的排程估的，有變動會更新在這裡：'].join('\n'),
    )
  })
})
