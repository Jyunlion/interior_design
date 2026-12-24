import type { FirstMeeting, FirstMeetingPhoto, Inspiration, Need, NeedInput, ProposalReaction } from '../api/types.ts'
import { styleNeeds, styleQuestionOf } from './firstMeetingNeeds.ts'
import type { ClientStyles } from './inspirationPicks.ts'
import { inspirationRooms, roomLabel, styleLabels } from './inspirations.ts'
import { styleOptions } from './intakeLifestyle.ts'

export const fewestStylePhotos = 6
export const usualStylePhotos = 16
export const mostStylePhotos = 20

const photosPerStyle = 2
const photosToConclude = 2
const fewRooms = 3

export type StylePhoto = Pick<Inspiration, 'id' | 'room' | 'styles'>
export type StyleReaction = ProposalReaction | 'skip'
export type StyleMark = { id: number; reaction: StyleReaction }
export type StyleOpinion = ProposalReaction | ''

export function toStylePhoto({ id, room, styles }: StylePhoto): StylePhoto {
  return { id, room, styles }
}

function countBy<T>(items: T[], keysOf: (item: T) => string[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const key of items.flatMap(keysOf)) {
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return counts
}

function stylesWorthAsking(photos: Inspiration[], size: number): string[] {
  const worth = (key: string) => {
    const tagged = photos.filter(({ styles }) => styles.includes(key))
    return Math.min(tagged.length, photosPerStyle) * 1000 + tagged.filter(({ favourite }) => favourite).length * 10 + Math.min(tagged.length, 9)
  }
  return styleOptions
    .map(({ key }) => ({ key, worth: worth(key) }))
    .filter((style) => style.worth > 0)
    .sort((a, b) => b.worth - a.worth)
    .slice(0, Math.floor(size / photosPerStyle))
    .map(({ key }) => key)
}

export function balancedPhotos(library: Inspiration[], seen: number[] = [], size = usualStylePhotos): Inspiration[] {
  const left = library.filter(({ withoutConsent }) => !withoutConsent)
  const picked: Inspiration[] = []
  const wanted = stylesWorthAsking(left, size)

  function take(fits: (photo: Inspiration) => boolean): boolean {
    const rooms = countBy(picked, ({ room }) => [room])
    const cost = ({ id, room, styles, favourite }: Inspiration) => (seen.includes(id) ? 100 : 0) + (styles.length === 0 ? 50 : 0) + (rooms.get(room) ?? 0) - (favourite ? 1.5 : 0)
    const [best] = left.filter(fits).sort((a, b) => cost(a) - cost(b))
    if (!best) {
      return false
    }
    picked.push(best)
    left.splice(left.indexOf(best), 1)
    return true
  }

  while (picked.length < size && left.length > 0) {
    const shown = countBy(picked, ({ styles }) => styles)
    const [rarest] = wanted.filter((style) => left.some(({ styles }) => styles.includes(style))).sort((a, b) => (shown.get(a) ?? 0) - (shown.get(b) ?? 0))
    take(({ styles }) => !rarest || styles.includes(rarest))
  }
  return picked
}

export function spreadText(photos: StylePhoto[]): string {
  const styles = countBy(photos, (photo) => photo.styles).size
  const rooms = countBy(photos, ({ room }) => (room ? [room] : [])).size
  return [styles > 0 && `${styles} 種風格`, rooms > 0 && `${rooms} 個空間`].filter(Boolean).join('、')
}

export type StyleTally = { key: string; liked: number; disliked: number }

export function tallyStyles(photos: StylePhoto[], marks: StyleMark[]): StyleTally[] {
  const count = (reaction: StyleReaction) => countBy(photos.filter(({ id }) => marks.some((mark) => mark.id === id && mark.reaction === reaction)), ({ styles }) => styles)
  const liked = count('like')
  const disliked = count('dislike')
  return styleOptions
    .map(({ key }) => ({ key, liked: liked.get(key) ?? 0, disliked: disliked.get(key) ?? 0 }))
    .filter((style) => style.liked + style.disliked > 0)
    .sort((a, b) => b.liked - b.disliked - (a.liked - a.disliked))
}

export function suggestedOpinion({ liked, disliked }: Pick<StyleTally, 'liked' | 'disliked'>): StyleOpinion {
  if (liked >= photosToConclude && liked > disliked) {
    return 'like'
  }
  return disliked >= photosToConclude && liked === 0 ? 'dislike' : ''
}

export type StyleRow = StyleTally & { label: string; opinion: StyleOpinion; before: StyleOpinion }

export function styleRows(tally: StyleTally[], known: ClientStyles, corrected: Record<string, StyleOpinion>): StyleRow[] {
  const unseen = styleOptions.filter(({ key }) => (known.liked.includes(key) || known.disliked.includes(key)) && !tally.some((style) => style.key === key)).map(({ key }) => ({ key, liked: 0, disliked: 0 }))
  return [...tally, ...unseen].map((style) => {
    const before: StyleOpinion = known.liked.includes(style.key) ? 'like' : known.disliked.includes(style.key) ? 'dislike' : ''
    return { ...style, label: styleLabels([style.key])[0], before, opinion: corrected[style.key] ?? (suggestedOpinion(style) || before) }
  })
}

export function stylesWith(rows: StyleRow[], opinion: ProposalReaction): string[] {
  return rows.filter((row) => row.opinion === opinion).map(({ key }) => key)
}

export function likedPlacesText(photos: StylePhoto[], marks: StyleMark[]): string {
  const rooms = countBy(photos.filter(({ id, room }) => room && marks.some((mark) => mark.id === id && mark.reaction === 'like')), ({ room }) => [room])
  const fewest = rooms.size <= fewRooms ? 1 : 2
  return inspirationRooms
    .filter(({ key }) => (rooms.get(key) ?? 0) >= fewest)
    .sort((a, b) => (rooms.get(b.key) ?? 0) - (rooms.get(a.key) ?? 0))
    .map(({ key }) => `${roomLabel(key)} ${rooms.get(key)}`)
    .join('、')
}

export function reactionsOf(marks: StyleMark[]): FirstMeetingPhoto[] {
  return marks.flatMap(({ id, reaction }) => (reaction === 'skip' ? [] : [{ inspirationId: id, reaction }]))
}

export function withEarlier(marks: StyleMark[], earlier: FirstMeetingPhoto[]): StyleMark[] {
  const answered = marks.filter(({ reaction }) => reaction !== 'skip')
  return [...answered, ...earlier.filter(({ inspirationId }) => !answered.some(({ id }) => id === inspirationId)).map(({ inspirationId, reaction }) => ({ id: inspirationId, reaction }))]
}

export type NeedChange = { before: string; after: string }

export function styleNeedChanges(needs: Pick<Need, 'sourceKey' | 'text'>[], rows: StyleRow[]): { inputs: NeedInput[]; changes: NeedChange[] } {
  const inputs = styleNeeds(stylesWith(rows, 'like'), stylesWith(rows, 'dislike'))
  const changes = (['stylesLiked', 'stylesDisliked'] as const).map((question) => ({
    before: needs.filter((need) => styleQuestionOf(need) === question).map(({ text }) => text).join('、'),
    after: inputs.find((need) => styleQuestionOf(need) === question)?.text ?? '',
  }))
  return { inputs, changes: changes.filter(({ before, after }) => before || after) }
}

export function reactionCountText(photos: Pick<FirstMeetingPhoto, 'reaction'>[]): string {
  const liked = photos.filter(({ reaction }) => reaction === 'like').length
  return [liked > 0 && `喜歡 ${liked} 張`, liked < photos.length && `不喜歡 ${photos.length - liked} 張`].filter(Boolean).join('、')
}

export function photosSeenBefore({ photos }: Pick<FirstMeeting, 'photos'>, marks: StyleMark[]): FirstMeetingPhoto[] {
  return photos.filter(({ inspirationId }) => !marks.some(({ id, reaction }) => id === inspirationId && reaction !== 'skip'))
}
