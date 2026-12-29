import { describe, expect, it } from 'vitest'
import { casePlace } from './casePlace.ts'

describe('casePlace', () => {
  it.each([
    ['新北市板橋區文化路一段 1 號', '王先生住宅', '板橋'],
    ['新竹縣竹北市光明六路', '林宅', '竹北'],
    ['嘉義市東區民族路', '林宅', '東區'],
    ['信義區松仁路', '林宅', '信義'],
    ['台北市某路 4 號', '新店區住宅翻修 4', '新店'],
    ['', '範例・信義區 28 坪老屋翻新', '信義'],
    ['', '遠雄社區翻修', '遠雄'],
    ['', '大安 陳宅', '大安'],
    ['', '陳公館', '陳公館'],
    ['', '28 坪', '坪'],
  ])('reads %j and %j as %j', (address, name, place) => {
    expect(casePlace({ address, name, clientName: '王先生' })).toBe(place)
  })

  it('falls back to the client when the name has no words', () => {
    expect(casePlace({ address: '', name: '28', clientName: '王先生' })).toBe('王先生')
  })
})
