import type { Inspiration } from '../api/types.ts'
import { foldText } from './clientList.ts'
import { type IntakeOption, styleOptions } from './intakeLifestyle.ts'

export const inspirationRooms: IntakeOption[] = [
  { key: 'living', label: '客廳' },
  { key: 'dining', label: '餐廳' },
  { key: 'kitchen', label: '廚房' },
  { key: 'master', label: '主臥' },
  { key: 'second', label: '次臥' },
  { key: 'kids', label: '小孩房' },
  { key: 'study', label: '書房' },
  { key: 'bath', label: '浴室' },
  { key: 'entry', label: '玄關' },
  { key: 'balcony', label: '陽台' },
  { key: 'detail', label: '細節' },
]

export function roomLabel(room: string): string {
  return inspirationRooms.find(({ key }) => key === room)?.label ?? ''
}

export function styleLabels(styles: string[]): string[] {
  return styleOptions.filter(({ key }) => styles.includes(key)).map(({ label }) => label)
}

export function tagText({ room, styles }: Pick<Inspiration, 'room' | 'styles'>): string {
  return [roomLabel(room), ...styleLabels(styles)].filter(Boolean).join('、')
}

export type InspirationFilter = { room: string; styles: string[]; favourite: boolean; untagged: boolean; query: string }

export const everyInspiration: InspirationFilter = { room: '', styles: [], favourite: false, untagged: false, query: '' }

function isUntagged({ room, styles }: Inspiration): boolean {
  return room === '' && styles.length === 0
}

export function filterInspirations(photos: Inspiration[], { room, styles, favourite, untagged, query }: InspirationFilter): Inspiration[] {
  const words = query.split(/\s+/).map(foldText).filter(Boolean)
  return photos.filter((photo) => {
    const text = foldText([photo.note, photo.source, photo.sourceCaseName, tagText(photo)].filter(Boolean).join(' '))
    return (
      (room === '' || photo.room === room) &&
      (styles.length === 0 || styles.some((style) => photo.styles.includes(style))) &&
      (!favourite || photo.favourite) &&
      (!untagged || isUntagged(photo)) &&
      words.every((word) => text.includes(word))
    )
  })
}

export function newestFirst(photos: Inspiration[], added: number[]): Inspiration[] {
  const isNew = ({ id }: Inspiration) => added.includes(id)
  return added.length > 0 ? [...photos.filter(isNew), ...photos.filter((photo) => !isNew(photo))] : photos
}

export function filterChoices(photos: Inspiration[], likedStyles: string[] = []): { rooms: IntakeOption[]; styles: IntakeOption[]; favourite: boolean; untagged: boolean } {
  const styles = styleOptions.filter(({ key }) => photos.some((photo) => photo.styles.includes(key)))
  return {
    rooms: inspirationRooms.filter(({ key }) => photos.some((photo) => photo.room === key)),
    styles: [...styles.filter(({ key }) => likedStyles.includes(key)), ...styles.filter(({ key }) => !likedStyles.includes(key))],
    favourite: photos.some((photo) => photo.favourite),
    untagged: photos.some(isUntagged),
  }
}

export function usageText({ proposedCases, likedByCases, dislikedByCases }: Pick<Inspiration, 'proposedCases' | 'likedByCases' | 'dislikedByCases'>): string {
  if (proposedCases === 0) {
    return ''
  }
  const reactions = [likedByCases > 0 && `${likedByCases} 案的業主喜歡`, dislikedByCases > 0 && `${dislikedByCases} 案的業主不要`].filter(Boolean)
  return [`提案用過 ${proposedCases} 案`, ...reactions].join('，')
}
