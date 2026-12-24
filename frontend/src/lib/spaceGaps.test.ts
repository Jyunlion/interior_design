import { describe, expect, it } from 'vitest'
import { blankItem, type DraftItem } from './items.ts'
import { spaceGaps, withOfferedSpaces } from './spaceGaps.ts'

function item(name: string, unitPrice = 1000, space?: string): DraftItem {
  return { ...blankItem(), key: name, name, unitPrice: String(unitPrice), space }
}

const offered = (names: string[], known: string[] = []) => spaceGaps(names.map((name) => item(name)), known)?.offers.map(({ name, space }) => `${name} → ${space}`)

describe('spaceGaps', () => {
  it('says how much has no room yet', () => {
    expect(spaceGaps([item('衣櫃', 3000, '主臥'), item('保護', 1000), item('')], [])).toEqual({ count: 1, amount: 1000, share: 25, offers: [] })
    expect(spaceGaps([item('衣櫃', 3000, '主臥')], [])).toBeNull()
  })

  it('is quiet when the quote does not use rooms and no name starts with one', () => {
    expect(spaceGaps([item('乳膠漆'), item('保護')], ['主臥'])).toBeNull()
  })

  it('offers the room a name starts with, spelled as the case spells it', () => {
    expect(offered(['主臥衣櫃', '全室保護', '主臥房門'])).toEqual(['主臥衣櫃 → 主臥', '主臥房門 → 主臥'])
    expect(offered(['主臥衣櫃', '大和室地板', '前陽臺防水'], ['主臥室', '大和室', '前陽台'])).toEqual(['主臥衣櫃 → 主臥室', '大和室地板 → 大和室', '前陽臺防水 → 前陽台'])
  })

  it('does not guess when a second room or two alike rooms are named', () => {
    expect(offered(['主臥浴室磁磚', '客廳餐廳乳膠漆', '乳膠漆（主臥）'], [])).toBeUndefined()
    expect(offered(['主臥浴室磁磚'], ['主臥浴室'])).toEqual(['主臥浴室磁磚 → 主臥浴室'])
    expect(offered(['次臥衣櫃'], ['次臥 A', '次臥 B'])).toBeUndefined()
  })

  it('fills only the offered lines', () => {
    const items = [item('主臥衣櫃'), item('保護')]
    expect(withOfferedSpaces(items, spaceGaps(items, [])!.offers).map(({ space }) => space)).toEqual(['主臥', undefined])
  })
})
