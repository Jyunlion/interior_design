import { describe, expect, it } from 'vitest'
import { repairCrewMessage } from './repairs.ts'

describe('repairCrewMessage', () => {
  it('names the case, address and the reported problem', () => {
    expect(repairCrewMessage({ name: '王宅', address: '信義路 1 號' }, { location: '主浴', description: '洗手台漏水' })).toBe(
      '師傅您好，王宅・信義路 1 號 業主報修：\n主浴：洗手台漏水\n請問什麼時候方便過去看？',
    )
  })

  it('says the photos follow when the client wrote nothing', () => {
    expect(repairCrewMessage({ name: '王宅', address: '' }, { location: '廚房', description: '' })).toBe(
      '師傅您好，王宅 業主報修：\n廚房，照片另外傳給您\n請問什麼時候方便過去看？',
    )
  })

  it('skips missing location and address', () => {
    expect(repairCrewMessage({ name: '王宅', address: '' }, { location: '', description: '門關不起來' })).toBe(
      '師傅您好，王宅 業主報修：\n門關不起來\n請問什麼時候方便過去看？',
    )
  })
})
