import { describe, expect, it } from 'vitest'
import type { LineItemView, QuoteSample } from '../api/types.ts'
import { firstView, itemSections } from './itemSections.ts'
import { bookPhotos, leftOutNotes, samplesOf, sharesOfWhole, shareText } from './quoteBook.ts'

function item(name: string, change: Partial<LineItemView> = {}): LineItemView {
  return { trade: '木作', name, unit: '式', quantityMilli: 1000, unitPrice: 100, brandModel: '', note: '', amount: 100, ...change }
}

function sample(photoId: number, change: Partial<QuoteSample> = {}): QuoteSample {
  return { space: '客廳', photoId, state: 'proposed', name: '地板', spec: '', ...change }
}

describe('sharesOfWhole', () => {
  it('gives each part its share, and a deduction none', () => {
    expect(sharesOfWhole([50, 25, 25])).toEqual([0.5, 0.25, 0.25])
    expect(sharesOfWhole([100, -20])).toEqual([1, 0])
    expect(sharesOfWhole([0])).toEqual([0])
  })

  it('writes the share in percent', () => {
    expect([0.354, 0.002, 0].map(shareText)).toEqual(['占 35%', '不到 1%', ''])
  })
})

describe('leftOutNotes', () => {
  it('keeps what is priced separately or left out in sight', () => {
    expect(leftOutNotes([item('三機安裝', { note: '不含機器' }), item('天花板', { note: '平釘' }), item('磁磚', { brandModel: '60×120', note: '磁磚另計' }), item('燈具（業主自備）')])).toEqual(['三機安裝：不含機器', '磁磚：磁磚另計', '燈具（業主自備）'])
  })
})

describe('leftOutNotes beside the exclusions of the quote', () => {
  it('shortens long notes, and says nothing twice', () => {
    expect(leftOutNotes([item('廚具', { note: 'E1 V313 桶身，含五金，不含龍頭。面板同電視牆' })])).toEqual(['廚具：不含龍頭'])
    expect(leftOutNotes([item('廚具', { note: '不含龍頭' }), item('冷氣', { note: '代購另計' }), item('窗簾（另計）'), item('馬桶', { note: '業主自備' })], ['廚具不含龍頭', '冷氣', '窗簾'])).toEqual(['馬桶：業主自備'])
    expect(leftOutNotes([item('浴櫃', { note: '不含龍頭' })], ['廚具不含龍頭'])).toEqual(['浴櫃：不含龍頭'])
  })
})

describe('firstView', () => {
  it('starts by room once most items have one', () => {
    expect(firstView([item('a', { space: '客廳' }), item('b', { space: '主臥' }), item('c')])).toBe('space')
    expect(firstView([item('a', { space: '客廳' }), item('b')])).toBe('trade')
    expect(firstView([item('a')])).toBe('trade')
  })

  it('keeps the arrangement of the first version, unless there is no space to show', () => {
    const placed = [item('a', { space: '客廳' }), item('b')]
    expect([firstView(placed, true), firstView(placed.slice(0, 1), false), firstView([item('a')], true)]).toEqual(['space', 'trade', 'trade'])
  })
})

describe('quote photos', () => {
  it('finds the photos of a room whatever its spelling', () => {
    const [section] = itemSections([item('a', { space: '客廳' })], 'space')
    expect(samplesOf(section.heading, [sample(1), sample(2, { space: '主臥' })]).map(({ photoId }) => photoId)).toEqual([1])
  })

  it('opens the cover first and never the same photo twice', () => {
    const photos = bookPhotos({ photo: { id: 5, state: 'scheme', scheme: '留白' } as never, samples: [sample(5, { state: 'scheme', name: '留白' }), sample(8, { spec: '超耐磨' })] })
    expect(photos.map(({ item: { id } }) => id)).toEqual([5, 8])
    expect(photos[1].spec).toBe('超耐磨　還沒選定')
    expect(bookPhotos({})).toEqual([])
  })
})
