import { describe, expect, it } from 'vitest'
import { meetingHighlights } from './meetingHighlights.ts'

describe('meetingHighlights', () => {
  it('puts what was chosen and changed first and counts what is still open', () => {
    const body = '1. 客廳 地板：選定「橡木」\n2. 主臥 更衣室：談過了，還沒有決定\n\n這次改了\n- 需求清單：新增「貓跳台」\n\n下次再談\n- 窗簾：帶樣品回去'
    expect(meetingHighlights(body)).toEqual({
      decided: [{ about: '客廳 地板', text: '選定「橡木」' }],
      changed: [{ about: '需求清單', text: '新增「貓跳台」' }],
      later: 2,
      whole: false,
    })
  })

  it('shows short handwritten notes whole', () => {
    expect(meetingHighlights('廚房可以開放\n【待辦】')).toEqual({ decided: [{ about: '', text: '廚房可以開放' }], changed: [], later: 0, whole: true })
  })

  it('never hides a long note without offering the full text', () => {
    expect(meetingHighlights('水'.repeat(200)).whole).toBe(false)
    expect(meetingHighlights(Array.from({ length: 9 }, (_, at) => `${at + 1}. 第 ${at} 件`).join('\n')).whole).toBe(false)
  })

  it('keeps a measure or time that starts a line', () => {
    expect(meetingHighlights('1.5 米走道\n14:00 到場').decided.map(({ about, text }) => [about, text])).toEqual([['', '1.5 米走道'], ['', '14:00 到場']])
  })
})
