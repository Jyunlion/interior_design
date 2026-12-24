import { expect, it } from 'vitest'
import type { FirstMeeting } from '../api/types.ts'
import { inspiration } from '../test/inspirations.ts'
import { likedPhotos, notesWithoutStyles } from './clientTaste.ts'

const meeting = { answers: [], intake: null, photos: [1, 2, 3].map((inspirationId) => ({ inspirationId, reaction: 'like' })) } as unknown as FirstMeeting

it('offers liked photos that are not in the proposal, disliked since or without consent', () => {
  const photos = [inspiration(1), inspiration(2), inspiration(3, { withoutConsent: true }), inspiration(4), inspiration(5)]
  const used = [{ photoId: 20, inspirationId: 2, liked: false, disliked: false }, { photoId: 40, inspirationId: 4, liked: true, disliked: false }]
  const ids = (placed: number[], given = used) => likedPhotos({ photos, used: given, meeting }, placed).ready.map(({ id }) => id)
  expect(ids([])).toEqual([1, 2, 4])
  expect(ids([20])).toEqual([1, 4])
  expect(ids([], [{ photoId: 10, inspirationId: 1, liked: false, disliked: true }])).toEqual([2])
  expect(likedPhotos({ photos, used, meeting }, []).withoutConsent).toBe(1)
})

it('drops only the style lines the survey wrote from the notes', () => {
  expect(notesWithoutStyles('預算：約 180 萬\n喜歡的風格：北歐、奶油風\n不喜歡的風格：工業風\n喜歡的風格：像她姊姊家')).toBe('預算：約 180 萬\n喜歡的風格：像她姊姊家')
})
