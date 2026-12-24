import { describe, expect, it } from 'vitest'
import type { FirstMeeting, FirstMeetingAnswer } from '../api/types.ts'
import { inspiration } from '../test/inspirations.ts'
import { emptyLifestyle } from './intakeLifestyle.ts'
import { clientStyles, clientStylesSource, clientStylesText, likedFirst, photoMarks, suggestedFilter } from './inspirationPicks.ts'

const photos = [inspiration(1, { room: 'living', styles: ['nordic'] }), inspiration(2, { room: 'bath', styles: ['cream'] })]

describe('suggestedFilter', () => {
  it('starts from the space and the styles the client likes, loosening until something is left', () => {
    expect(suggestedFilter(photos, '客廳', ['nordic', 'industrial'])).toMatchObject({ room: 'living', styles: ['nordic'] })
    expect(suggestedFilter(photos, '客廳', ['cream'])).toMatchObject({ room: 'living', styles: [] })
    expect(suggestedFilter(photos, '廚房', ['cream'])).toMatchObject({ room: '', styles: ['cream'] })
    expect(suggestedFilter(photos, '廚房', [])).toMatchObject({ room: '', styles: [] })
  })

  it('does not hide a photo the client liked behind the style tags', () => {
    const library = [...photos, inspiration(3, { room: 'living', styles: [] })]
    expect(suggestedFilter(library, '客廳', ['nordic'], [3])).toMatchObject({ room: 'living', styles: [] })
    expect(suggestedFilter(library, '客廳', ['nordic'], [1])).toMatchObject({ room: 'living', styles: ['nordic'] })
  })
})

describe('clientStyles', () => {
  const answer = (key: string, picked: string[]): FirstMeetingAnswer => ({ key, picked, value: '', note: '', skipped: false })
  const intake = { spaces: '', lifestyle: { ...emptyLifestyle, stylesLiked: ['nordic'], stylesDisliked: ['industrial'] } } as unknown as FirstMeeting['intake']

  it('prefers what was answered at the first meeting over the survey', () => {
    expect(clientStyles({ answers: [answer('stylesLiked', ['cream'])], intake })).toEqual({ liked: ['cream'], disliked: ['industrial'] })
    expect(clientStyles({ answers: [], intake: null })).toEqual({ liked: [], disliked: [] })
  })

  it('lets the photos they looked at replace the survey and says where the styles came from', () => {
    const seen: FirstMeeting['photos'] = [{ inspirationId: 1, reaction: 'like' }, { inspirationId: 2, reaction: 'dislike' }]
    const fromPhotos = { answers: [answer('stylesLiked', ['cream'])], intake, stylesFromPhotos: true, photos: seen }
    expect(clientStyles(fromPhotos)).toEqual({ liked: ['cream'], disliked: [] })
    expect(clientStylesSource(fromPhotos)).toBe('一起看照片選的（喜歡 1 張、不喜歡 1 張）')
    expect(clientStylesSource({ answers: [answer('stylesLiked', ['cream'])], intake, photos: [] })).toBe('見面時說的、需求調查填的')
    expect(clientStylesSource({ answers: [], intake, photos: [] })).toBe('需求調查填的')
  })

  it('says it in one line', () => {
    expect(clientStylesText({ liked: ['nordic', 'cream'], disliked: ['industrial'] })).toBe('業主喜歡北歐、奶油風；不喜歡工業風')
    expect(clientStylesText({ liked: [], disliked: [] })).toBe('')
  })
})

describe('photoMarks', () => {
  it('marks a photo once: already here, then disliked, then liked', () => {
    const used = [
      { photoId: 10, inspirationId: 1, liked: true, disliked: false },
      { photoId: 11, inspirationId: 1, liked: false, disliked: true },
      { photoId: 12, inspirationId: 2, liked: true, disliked: false },
      { photoId: 13, inspirationId: 3, liked: false, disliked: true },
      { photoId: 14, inspirationId: 4, liked: false, disliked: false },
    ]
    expect([...photoMarks(used, [13])]).toEqual([
      [1, 'disliked'],
      [2, 'liked'],
      [3, 'placed'],
    ])
  })

  it('adds what the client said while looking at photos, unless a proposal says otherwise, and puts the liked first', () => {
    const marks = photoMarks([{ photoId: 10, inspirationId: 1, liked: false, disliked: true }], [], [
      { inspirationId: 1, reaction: 'like' },
      { inspirationId: 2, reaction: 'like' },
      { inspirationId: 3, reaction: 'dislike' },
    ])
    expect([...marks]).toEqual([
      [1, 'disliked'],
      [2, 'liked'],
      [3, 'disliked'],
    ])
    expect(likedFirst([{ id: 1 }, { id: 3 }, { id: 2 }], marks).map(({ id }) => id)).toEqual([2, 1, 3])
  })
})
