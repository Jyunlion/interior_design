import { describe, expect, it } from 'vitest'
import type { ProposalItem, ProposalOption, ProposalSection } from '../api/types.ts'
import { coverPhoto, photosInOrder, spreadOf } from './proposalSpread.ts'

function item(id: number, title = '', spec = ''): ProposalItem {
  return { id, photoId: id * 10, title, spec, reaction: '' }
}

function section(id: number, ...items: ProposalItem[]): ProposalSection {
  return { id, name: '客廳', description: '', colors: [], items }
}

function option(id: number, ...sections: ProposalSection[]): ProposalOption {
  return { id, name: `方案 ${id}`, description: '', chosen: false, sections }
}

const ids = (photos: { item: ProposalItem }[]) => photos.map((photo) => photo.item.id)

describe('spreadOf', () => {
  it('opens with a scene and lists named materials with their spec apart', () => {
    const living = section(1, item(1, '木地板', '淺橡木'), item(2), item(3, '布沙發'), item(4, '參考圖', '光線'))
    const { lead, rows, samples } = spreadOf(living, option(1, living))
    expect(lead?.item.id).toBe(2)
    expect(rows.map(ids)).toEqual([[3, 4]])
    expect(ids(samples)).toEqual([1])
  })

  it('leads with the first material when there is no scene', () => {
    const materials = section(1, item(1, '木地板', '淺橡木'), item(2, '塗料', '暖白'))
    const { lead, rows, samples } = spreadOf(materials, option(1, materials))
    expect(lead?.item.id).toBe(1)
    expect(rows).toEqual([])
    expect(ids(samples)).toEqual([2])
  })

  it('does not open the first space with the photo that is already on the cover', () => {
    const living = section(1, item(1), item(2), item(3))
    expect(spreadOf(living, option(1, living), 1).lead?.item.id).toBe(2)
    expect(ids(photosInOrder([option(1, living)], 1))).toEqual([2, 1, 3])
    const single = section(2, item(5))
    expect(spreadOf(single, option(1, single), 5).lead?.item.id).toBe(5)
  })

  it('numbers photos the way the designer placed them', () => {
    const living = section(1, item(1), item(2, '木地板', '淺橡木'), item(3))
    expect(photosInOrder([option(1, living)], 1).map(({ label }) => label)).toEqual(['客廳照片 3', '客廳照片 1', '木地板'])
  })
})

describe('coverPhoto', () => {
  it('takes the first photo of the first scheme that has one', () => {
    expect(coverPhoto([option(1, section(1)), option(2, section(2), section(3, item(7)))])?.id).toBe(7)
    expect(coverPhoto([option(1, section(1))])).toBeUndefined()
  })

  it('takes the chosen scheme once there is one', () => {
    expect(coverPhoto([option(1, section(1, item(1))), { ...option(2, section(2, item(2))), chosen: true }])?.id).toBe(2)
  })
})

describe('coverPhoto', () => {
  it('uses the photo picked as cover, unless the client chose a scheme', () => {
    const picked = option(1, section(1, item(1), { ...item(2), cover: true }))
    const other = option(2, section(2, item(3)))
    expect(coverPhoto([picked, other])?.id).toBe(2)
    expect(coverPhoto([other, picked])?.id).toBe(2)
    expect(coverPhoto([picked, { ...other, chosen: true }])?.id).toBe(3)
    expect(coverPhoto([other])?.id).toBe(3)
  })
})
