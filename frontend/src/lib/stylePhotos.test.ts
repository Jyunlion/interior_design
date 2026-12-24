import { describe, expect, it } from 'vitest'
import type { Inspiration } from '../api/types.ts'
import { inspiration } from '../test/inspirations.ts'
import { balancedPhotos, likedPlacesText, spreadText, styleNeedChanges, styleRows, suggestedOpinion, tallyStyles, withEarlier } from './stylePhotos.ts'

const rooms = ['living', 'kitchen', 'master', 'bath']
const styles = ['modern', 'nordic', 'cream', 'industrial']
const nothingKnown = { liked: [], disliked: [] }

function library(perStyle: number): Inspiration[] {
  return styles.flatMap((style, row) => Array.from({ length: perStyle }, (_, index) => inspiration(row * 100 + index + 1, { styles: [style], room: rooms[index % rooms.length] })))
}

const countOf = (photos: Inspiration[], fits: (photo: Inspiration) => boolean) => photos.filter(fits).length

describe('balancedPhotos', () => {
  it('spreads the set over styles and spaces and never shows one style twice in a row', () => {
    const picked = balancedPhotos(library(30))
    expect(picked).toHaveLength(16)
    expect(styles.map((style) => countOf(picked, (photo) => photo.styles.includes(style)))).toEqual([4, 4, 4, 4])
    expect(rooms.map((room) => countOf(picked, (photo) => photo.room === room))).toEqual([4, 4, 4, 4])
    expect(picked.some((photo, index) => photo.styles[0] === picked[index + 1]?.styles[0])).toBe(false)
  })

  it('takes favourites first, new photos before seen ones and leaves out photos without consent', () => {
    const favourite = inspiration(900, { styles: ['cream'], room: 'living', favourite: true })
    const secret = inspiration(901, { styles: ['cream'], favourite: true, withoutConsent: true })
    const picked = balancedPhotos([...library(8), favourite, secret], [1, 2, 3, 4]).map(({ id }) => id)
    expect(picked).toContain(900)
    expect(picked).not.toContain(901)
    expect(picked.filter((id) => id <= 4)).toEqual([])
  })

  it('takes a small library whole, untagged photos last', () => {
    const picked = balancedPhotos([inspiration(1), ...library(2)])
    expect(picked).toHaveLength(9)
    expect(picked.at(-1)?.id).toBe(1)
    expect(spreadText(picked)).toBe('4 種風格、2 個空間')
  })
})

describe('what the client likes', () => {
  it('concludes nothing from one photo and no dislike of a style with a liked photo', () => {
    expect(suggestedOpinion({ liked: 1, disliked: 0 })).toBe('')
    expect(suggestedOpinion({ liked: 0, disliked: 1 })).toBe('')
    expect(suggestedOpinion({ liked: 1, disliked: 4 })).toBe('')
    expect(suggestedOpinion({ liked: 2, disliked: 2 })).toBe('')
    expect(suggestedOpinion({ liked: 2, disliked: 1 })).toBe('like')
    expect(suggestedOpinion({ liked: 0, disliked: 2 })).toBe('dislike')
  })

  const photos = [
    inspiration(1, { styles: ['cream', 'japanese'], room: 'living' }),
    inspiration(2, { styles: ['cream'], room: 'living' }),
    inspiration(3, { styles: ['industrial'], room: 'kitchen' }),
    inspiration(4, { styles: ['industrial'], room: 'bath' }),
  ]
  const marks = [
    { id: 1, reaction: 'like' as const },
    { id: 2, reaction: 'like' as const },
    { id: 3, reaction: 'dislike' as const },
    { id: 4, reaction: 'skip' as const },
  ]

  it('counts photos per style and space', () => {
    expect(tallyStyles(photos, marks)).toEqual([
      { key: 'cream', liked: 2, disliked: 0 },
      { key: 'japanese', liked: 1, disliked: 0 },
      { key: 'industrial', liked: 0, disliked: 1 },
    ])
    expect(likedPlacesText(photos, marks)).toBe('客廳 2')
  })

  it('counts earlier photos too, with the latest answer to the same photo', () => {
    const all = withEarlier(marks, [
      { inspirationId: 1, reaction: 'dislike' },
      { inspirationId: 4, reaction: 'dislike' },
    ])
    expect(all.map(({ id, reaction }) => [id, reaction])).toEqual([
      [1, 'like'],
      [2, 'like'],
      [3, 'dislike'],
      [4, 'dislike'],
    ])
  })

  it('starts from the photos, keeps what was said before and lets her correct both', () => {
    const rows = styleRows(tallyStyles(photos, marks), { liked: ['nordic'], disliked: ['cream'] }, { japanese: 'dislike' })
    expect(rows.map(({ key, before, opinion }) => [key, before, opinion])).toEqual([
      ['cream', 'dislike', 'like'],
      ['japanese', '', 'dislike'],
      ['industrial', '', ''],
      ['nordic', 'like', 'like'],
    ])
  })

  it('says which need lines are rewritten, added or taken out', () => {
    const rows = styleRows(tallyStyles(photos, marks), nothingKnown, {})
    const { inputs, changes } = styleNeedChanges([{ sourceKey: 'intake:stylesLiked', text: '喜歡的風格：北歐' }, { sourceKey: 'meeting:stylesDisliked=不要的風格：美式', text: '不要的風格：美式' }], rows)
    expect(inputs).toEqual([{ space: '全室', text: '喜歡的風格：奶油風', priority: 'want', sourceKey: 'meeting:stylesLiked=喜歡的風格：奶油風' }])
    expect(changes).toEqual([
      { before: '喜歡的風格：北歐', after: '喜歡的風格：奶油風' },
      { before: '不要的風格：美式', after: '' },
    ])
  })
})
