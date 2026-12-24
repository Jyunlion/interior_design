import { describe, expect, it } from 'vitest'
import { inspiration } from '../test/inspirations.ts'
import { everyInspiration, filterChoices, filterInspirations, newestFirst, tagText, usageText } from './inspirations.ts'

const photos = [
  inspiration(1, { room: 'living', styles: ['nordic'], note: '電視牆 收邊', favourite: true }),
  inspiration(2, { room: 'living', styles: ['cream', 'japanese'], source: 'IKEA' }),
  inspiration(3, { room: 'bath', styles: ['nordic'], sourceCaseName: '王宅' }),
  inspiration(4),
]

const found = (filter: Partial<typeof everyInspiration>) => filterInspirations(photos, { ...everyInspiration, ...filter }).map(({ id }) => id)

describe('filterInspirations', () => {
  it('narrows by room and accepts any of the picked styles', () => {
    expect(found({})).toEqual([1, 2, 3, 4])
    expect(found({ room: 'living' })).toEqual([1, 2])
    expect(found({ room: 'living', styles: ['cream', 'japanese'] })).toEqual([2])
    expect(found({ styles: ['nordic', 'cream'] })).toEqual([1, 2, 3])
    expect(found({ favourite: true })).toEqual([1])
    expect(found({ untagged: true })).toEqual([4])
  })

  it('searches note, source, case and tags for every word', () => {
    expect(found({ query: '收邊 電視' })).toEqual([1])
    expect(found({ query: 'ikea' })).toEqual([2])
    expect(found({ query: '王宅 浴室' })).toEqual([3])
    expect(found({ query: '王宅 客廳' })).toEqual([])
    expect(found({ query: '  ' })).toHaveLength(4)
  })
})

describe('filterChoices', () => {
  it('offers only tags in use, with the styles the client likes first', () => {
    const choices = filterChoices(photos, ['cream'])
    expect(choices.rooms.map(({ label }) => label)).toEqual(['客廳', '浴室'])
    expect(choices.styles[0].key).toBe('cream')
    expect(choices.styles).toHaveLength(3)
    expect(choices).toMatchObject({ favourite: true, untagged: true })
    expect(filterChoices([])).toEqual({ rooms: [], styles: [], favourite: false, untagged: false })
  })
})

describe('texts', () => {
  it('describes tags and use across cases', () => {
    expect(tagText(photos[0])).toBe('客廳、北歐')
    expect(tagText(photos[3])).toBe('')
    expect(usageText(photos[0])).toBe('')
    expect(usageText({ proposedCases: 3, likedByCases: 2, dislikedByCases: 1 })).toBe('提案用過 3 案，2 案的業主喜歡，1 案的業主不要')
  })

  it('shows the photos just added first and keeps the order of the rest', () => {
    expect(newestFirst(photos, [3, 4]).map(({ id }) => id)).toEqual([3, 4, 1, 2])
    expect(newestFirst(photos, [])).toBe(photos)
  })
})
