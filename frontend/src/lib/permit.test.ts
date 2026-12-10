import { describe, expect, it } from 'vitest'
import { permitNotice } from './permit.ts'

describe('permitNotice', () => {
  it('warns when work has started without a permit', () => {
    expect(permitNotice('', false, false).warning).toBe(false)
    expect(permitNotice('', true, false)).toEqual({ text: '此案需申請室內裝修許可，還沒送審。取得施工許可前不可開工。', warning: true })
    expect(permitNotice('reviewing', true, false).warning).toBe(true)
  })

  it('reminds about the completion inspection once the case is finished', () => {
    expect(permitNotice('approved', true, false).warning).toBe(false)
    expect(permitNotice('approved', false, true)).toEqual({ text: '已完工，記得申請竣工查驗，取得室內裝修合格證明。', warning: true })
    expect(permitNotice('certified', false, true).warning).toBe(false)
  })
})
