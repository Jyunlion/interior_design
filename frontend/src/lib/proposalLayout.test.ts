import { describe, expect, it } from 'vitest'
import type { ProposalItemInput } from '../api/types.ts'
import { canMoveToOption, coverPlace, laidOut, neighbour, photoDropped, photoIdsOf, photoMoved, photoToNewSpace, photoToOption, withCover, withLikedPhotos } from './proposalLayout.ts'
import type { DraftOption, DraftSection } from './proposals.ts'

const photo = (photoId: number, given: Partial<ProposalItemInput> = {}): ProposalItemInput => ({ photoId, title: '', spec: '', ...given })
const section = (key: number, name: string, ...ids: number[]): DraftSection => ({ key, name, description: '', colors: [], items: ids.map((id) => photo(id)) })
const option = (key: number, ...sections: DraftSection[]): DraftOption => ({ key, name: `方案 ${key}`, description: '', sections })
const spaces = (options: DraftOption[]) => options.map(({ sections }) => sections.map(({ name, items }) => [name, items.map(({ photoId }) => photoId)]))

describe('moving photos', () => {
  it('steps in the order the client sees, keeping scenes and material samples apart', () => {
    const living: DraftSection = { ...section(1, '客廳'), items: [photo(1, { title: '木地板', spec: '橡木' }), photo(2), photo(3)] }
    expect(laidOut(living).map(({ item }) => item.photoId)).toEqual([2, 3, 1])
    expect(neighbour(living, 1, -1)).toBeUndefined()
    expect(neighbour(living, 2, 1)).toBe(3)
    expect(photoMoved(living, 2, 1).items.map(({ photoId }) => photoId)).toEqual([1, 3, 2])
    expect(photoMoved(living, 2, -1)).toBe(living)
  })

  it('drops beside a photo or at the end of a space, never twice in one space', () => {
    const options = [option(1, section(1, '客廳', 1, 2, 3), section(2, '廚房', 4, 1))]
    const from = (photoId: number) => ({ optionKey: 1, sectionKey: 1, photoId })
    expect(spaces(photoDropped(options, from(3), { sectionKey: 1, beside: 1 }))[0][0]).toEqual(['客廳', [3, 1, 2]])
    expect(spaces(photoDropped(options, from(1), { sectionKey: 1, beside: 2, after: true }))[0][0]).toEqual(['客廳', [2, 1, 3]])
    expect(spaces(photoDropped(options, from(2), { sectionKey: 2 }))).toEqual([[['客廳', [1, 3]], ['廚房', [4, 1, 2]]]])
    expect(photoDropped(options, from(1), { sectionKey: 2 })).toBe(options)
  })

  it('finds or adds the space of the same name in another scheme', () => {
    const options = [option(1, section(901, '客廳', 1, 2)), option(2, section(902, '客廳', 2))]
    const from = { optionKey: 1, sectionKey: 901, photoId: 1 }
    expect(spaces(photoToOption(options, from, 2).options)).toEqual([[['客廳', [2]]], [['客廳', [2, 1]]]])
    expect(canMoveToOption(options, { ...from, photoId: 2 }, options[1])).toBe(false)
    const moved = photoToNewSpace(options, from, '廚房')
    expect(spaces(moved.options)[0]).toEqual([['客廳', [2]], ['廚房', [1]]])
    expect(moved.options[0].sections[1].key).toBe(moved.place.sectionKey)
  })
})

it('keeps one cover, the first photo until another is picked', () => {
  const options = [option(1, section(1, '客廳', 1, 2)), option(2, section(2, '客廳', 1))]
  expect(coverPlace(options)).toMatchObject({ sectionKey: 1, photoId: 1 })
  const first = withCover(options, { optionKey: 1, sectionKey: 1, photoId: 2 })
  const second = withCover(first, { optionKey: 2, sectionKey: 2, photoId: 1 })
  expect(coverPlace(first)).toMatchObject({ sectionKey: 1, photoId: 2 })
  expect(second.flatMap(({ sections }) => sections.flatMap(({ items }) => items.filter(({ cover }) => cover)))).toHaveLength(1)
  expect(coverPlace(second)).toMatchObject({ optionKey: 2, photoId: 1 })
})

describe('withLikedPhotos', () => {
  const colors = [{ name: '米白', hex: '#f3ece0' }]
  const liked = (room: string, ...ids: number[]) => ({ room, items: ids.map((id) => photo(id)), colors })

  it('fills an empty scheme space by space in a sensible order', () => {
    const placed = withLikedPhotos(option(1, section(1, '廚房'), section(2, '整體風格')), [liked('living', 1, 2), liked('kitchen', 3)])
    expect(spaces([placed])).toEqual([[['客廳', [1, 2]], ['廚房', [3]]]])
    expect(placed.sections.map((each) => each.colors)).toEqual([colors, colors])
  })

  it('keeps the order, colours and photos that are already there', () => {
    const own = [{ name: '墨綠', hex: '#224433' }]
    const placed = withLikedPhotos(option(1, { ...section(1, '廚房', 3), colors: own }, section(2, '客廳與餐廳', 9)), [liked('', 5), liked('living', 9, 1), liked('kitchen', 3, 4)])
    expect(placed.sections[0]).toMatchObject({ name: '廚房', colors: own })
    expect(photoIdsOf([placed]).toSorted((a, b) => a - b)).toEqual([1, 3, 4, 5, 9])
    expect(placed.sections.find(({ name }) => name === '整體風格')?.items).toHaveLength(1)
  })
})
