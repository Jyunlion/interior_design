import type { CaseInspirationPhoto, FirstMeeting, FirstMeetingPhoto, Inspiration } from '../api/types.ts'
import { hasAnswer, intakeAnswers } from './firstMeeting.ts'
import { everyInspiration, filterInspirations, type InspirationFilter, styleLabels } from './inspirations.ts'
import { roomOfSpace } from './roomOfSpace.ts'

export const maxInspirationPicks = 30

export function suggestedFilter(photos: Inspiration[], space: string, likedStyles: string[], likedPhotos: number[] = []): InspirationFilter {
  const room = roomOfSpace(space)
  const known = likedStyles.filter((style) => photos.some((photo) => photo.styles.includes(style)))
  const hidesLiked = photos.some((photo) => likedPhotos.includes(photo.id) && photo.room === room && !known.some((style) => photo.styles.includes(style)))
  const styles = hidesLiked ? [] : known
  const tries = [{ room, styles }, { room, styles: [] }, { room: '', styles }].map((tags) => ({ ...everyInspiration, ...tags }))
  return tries.find((filter) => filterInspirations(photos, filter).length > 0) ?? everyInspiration
}

export type ClientStyles = { liked: string[]; disliked: string[] }

type StyleAnswers = Pick<FirstMeeting, 'answers' | 'intake' | 'stylesFromPhotos'>

export function clientStyles({ answers, intake, stylesFromPhotos }: StyleAnswers): ClientStyles {
  const surveyed = stylesFromPhotos ? {} : intakeAnswers(intake)
  const picked = (key: string) => {
    const asked = answers.find((answer) => answer.key === key)
    return (hasAnswer(asked) ? asked : surveyed[key])?.picked ?? []
  }
  return { liked: picked('stylesLiked'), disliked: picked('stylesDisliked') }
}

export function clientStylesText({ liked, disliked }: ClientStyles): string {
  const line = (title: string, styles: string[]) => (styles.length > 0 ? `${title}${styleLabels(styles).join('、')}` : '')
  return [line('業主喜歡', liked), line('不喜歡', disliked)].filter(Boolean).join('；')
}

export function reactionCountText(photos: Pick<FirstMeetingPhoto, 'reaction'>[]): string {
  const liked = photos.filter(({ reaction }) => reaction === 'like').length
  return [liked > 0 && `喜歡 ${liked} 張`, liked < photos.length && `不喜歡 ${photos.length - liked} 張`].filter(Boolean).join('、')
}

export function clientStylesSource({ answers, intake, stylesFromPhotos, photos }: StyleAnswers & Pick<FirstMeeting, 'photos'>): string {
  if (stylesFromPhotos) {
    return `一起看照片選的（${reactionCountText(photos)}）`
  }
  const surveyed = intakeAnswers(intake)
  const keys = ['stylesLiked', 'stylesDisliked']
  const told = keys.filter((key) => hasAnswer(answers.find((answer) => answer.key === key)))
  const filled = keys.some((key) => !told.includes(key) && surveyed[key]?.picked.length)
  return [told.length > 0 && '見面時說的', filled && '需求調查填的'].filter(Boolean).join('、')
}

export type PhotoMark = 'placed' | 'disliked' | 'liked'

const markOrder: PhotoMark[] = ['placed', 'disliked', 'liked']

export function photoMarks(photos: CaseInspirationPhoto[], placed: number[], seen: FirstMeetingPhoto[] = []): Map<number, PhotoMark> {
  const marks = new Map<number, PhotoMark>()
  for (const { photoId, inspirationId, liked, disliked } of photos) {
    const seen = { placed: placed.includes(photoId), disliked, liked }
    const mark = markOrder.find((one) => seen[one] || marks.get(inspirationId) === one)
    if (mark) {
      marks.set(inspirationId, mark)
    }
  }
  for (const { inspirationId, reaction } of seen) {
    if (!marks.has(inspirationId)) {
      marks.set(inspirationId, reaction === 'like' ? 'liked' : 'disliked')
    }
  }
  return marks
}

export function likedFirst<T extends Pick<Inspiration, 'id'>>(photos: T[], marks: Map<number, PhotoMark>): T[] {
  const isLiked = ({ id }: T) => marks.get(id) === 'liked'
  return [...photos.filter(isLiked), ...photos.filter((photo) => !isLiked(photo))]
}
