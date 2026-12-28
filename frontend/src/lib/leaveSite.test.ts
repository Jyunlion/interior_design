import { describe, expect, it } from 'vitest'
import { headingHome, leaveAnswerText, leaveChoices } from './leaveSite.ts'

const at = (clock: string) => new Date(`2026-12-26T${clock}:00+08:00`)

describe('離開前看一眼', () => {
  it('早上不問，中午以後到清晨五點前才問', () => {
    expect(['04:59', '05:00', '08:00', '11:59', '12:00', '17:30', '00:30'].filter((clock) => headingHome(at(clock)))).toEqual(['04:59', '12:00', '17:30', '00:30'])
  })

  it('只有自己在場時一個按鈕就包含鎖門，還有人在才問是不是最後走', () => {
    const lines = ['水關了']
    const lastLines = ['門鎖了']
    expect(leaveChoices({ lines, lastLines, alone: true })).toEqual([{ last: true, label: '都好了' }])
    expect(leaveChoices({ lines, lastLines })).toEqual([{ last: false, label: '都好了，還有人在' }, { last: true, label: '都好了，我最後走' }])
    expect(leaveChoices({ lines: [], lastLines })).toEqual([{ last: true, label: '都好了，我最後走' }])
    expect(leaveChoices({ lines, lastLines: [] })).toEqual([{ last: false, label: '都好了' }])
  })

  it('回覆後寫出時間、誰、是不是最後走', () => {
    expect(leaveAnswerText({ by: '阿德', at: '2026-12-26T09:20:00Z', last: false })).toBe('✓ 17:20 阿德離開前看過，都好了')
    expect(leaveAnswerText({ by: '阿德', at: '2026-12-26T09:20:00Z', last: true })).toBe('✓ 17:20 阿德最後離開，看過都好了')
  })
})
