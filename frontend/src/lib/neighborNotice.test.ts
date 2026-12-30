import { describe, expect, it } from 'vitest'
import { neighborNotice } from '../test/neighborNotice.ts'
import { loudChoice, loudDays, loudText, noisyLines, noticeMessage, noticeText, tidied } from './neighborNotice.ts'

describe('the notice for the neighbours', () => {
  it('reads as one message that anyone can forward', () => {
    expect(noticeMessage(neighborNotice, noticeText(neighborNotice)).split('\n')).toEqual([
      '【施工公告】5樓',
      '施工期間：2099/1/5（一）～3/20（五）',
      '施工時間：週一～週六 09:00–17:00（週日、國定假日不施工）',
      '',
      '聲音比較大的日子（大約）：',
      '・1/5（一）～1/9（五） 拆除',
      '・1/12（一）～1/14（三） 水電',
      '',
      '有事請找：木光設計 02-27001234',
      '施工期間造成不便，請多包涵。日期可能會依現場調整。',
    ])
  })

  it('leaves out noisy days when there are none, and writes both years over new year', () => {
    const quiet = { ...neighborNotice, from: '2098-12-22', noise: [neighborNotice.noise[2]] }
    const message = noticeMessage(quiet, { ...noticeText(quiet), contactName: '' })
    expect(message).not.toContain('聲音比較大')
    expect(message).toContain('2098/12/22（一）～2099/3/20（五）')
    expect(message).toContain('有事請找：02-27001234')
  })

  it('lists noisy trades by date', () => {
    expect(noisyLines([...neighborNotice.noise].reverse()).map(({ trade }) => trade)).toEqual(['拆除', '水電'])
  })

  it('turns the picked last loud day into the choice that is saved', () => {
    const [demolition, wiring, paint] = neighborNotice.noise
    expect([demolition, wiring, paint].map(loudDays)).toEqual([5, 3, 0])
    expect([demolition, wiring, paint].map(loudText)).toEqual(['5 天都吵', '前 3 天會吵', '不會吵'])
    expect(loudDays({ ...wiring, days: 20 })).toBe(8)
    expect(loudChoice(wiring, 5)).toEqual({ trade: '水電', on: true, days: 5 })
    expect(loudChoice(wiring, 8)).toEqual({ trade: '水電', on: true, days: 0 })
    expect(loudChoice(wiring, 0)).toEqual({ trade: '水電', on: false, days: 0 })
  })

  it('tidies what was typed the way it is saved', () => {
    expect(tidied({ place: ' A棟  5樓 ', contactName: ' ', contactPhone: '02 ' })).toEqual({ place: 'A棟 5樓', contactName: '', contactPhone: '02' })
  })

  it('says the days once in the LINE text', () => {
    const mixed = { ...neighborNotice, workHours: '平日 09:00–17:00' }
    expect(noticeMessage(mixed, noticeText(mixed))).toContain('施工時間：週一～週六 09:00–17:00（')
  })
})
