import type { ProposalColor, ProposalItemInput } from '../api/types.ts'
import { inspirationRooms, roomLabel } from './inspirations.ts'
import { type DraftOption, type DraftSection, blankSection, maxProposalSections, sectionHasContent, sectionNames } from './proposals.ts'
import { isSample, type Shape, shapeInRow, type SpreadPhoto, spreadOf } from './proposalSpread.ts'
import { roomOfSpace } from './roomOfSpace.ts'

export type PhotoPlace = { optionKey: number; sectionKey: number; photoId: number }

export type LaidPhoto = SpreadPhoto & { shape: Shape; index: number }

const overall = sectionNames[0]

export function laidOut({ key, name, description, colors, items }: DraftSection): LaidPhoto[] {
  const section = { id: key, name, description, colors, items: items.map((item, index) => ({ ...item, id: index, reaction: item.reaction ?? ('' as const) })) }
  const { lead, rows, samples } = spreadOf(section, { id: 0, name: '', description: '', chosen: false, sections: [section] })
  const laid = (photo: SpreadPhoto, shape: Shape): LaidPhoto => ({ ...photo, shape, index: photo.item.id })
  return [...(lead ? [laid(lead, 'lead')] : []), ...rows.flatMap((row) => row.map((photo, at) => laid(photo, shapeInRow(row, at)))), ...samples.map((photo) => laid(photo, 'sample'))]
}

export function neighbour(section: DraftSection, photoId: number, by: -1 | 1): number | undefined {
  const photos = laidOut(section)
  const moving = photos.find(({ item }) => item.photoId === photoId)
  if (!moving) {
    return undefined
  }
  const alike = photos.filter((photo) => isSample(photo) === isSample(moving))
  return alike[alike.indexOf(moving) + by]?.item.photoId
}

export function photoMoved(section: DraftSection, photoId: number, by: -1 | 1): DraftSection {
  const other = neighbour(section, photoId, by)
  if (other === undefined) {
    return section
  }
  const items = [...section.items]
  const from = items.findIndex((item) => item.photoId === photoId)
  const to = items.findIndex((item) => item.photoId === other)
  items[from] = section.items[to]
  items[to] = section.items[from]
  return { ...section, items }
}

function sectionAt(options: DraftOption[], { optionKey, sectionKey }: Omit<PhotoPlace, 'photoId'>): DraftSection | undefined {
  return options.find(({ key }) => key === optionKey)?.sections.find(({ key }) => key === sectionKey)
}

export function photoAt(options: DraftOption[], place: PhotoPlace): ProposalItemInput | undefined {
  return sectionAt(options, place)?.items.find(({ photoId }) => photoId === place.photoId)
}

export function withSection(options: DraftOption[], sectionKey: number, update: (section: DraftSection) => DraftSection): DraftOption[] {
  return options.map((option) => (option.sections.some(({ key }) => key === sectionKey) ? { ...option, sections: option.sections.map((section) => (section.key === sectionKey ? update(section) : section)) } : option))
}

export type DropSpot = { sectionKey: number; beside?: number; after?: boolean }

export function photoDropped(options: DraftOption[], from: PhotoPlace, { sectionKey, beside, after = false }: DropSpot): DraftOption[] {
  const item = photoAt(options, from)
  const target = options.flatMap(({ sections }) => sections).find(({ key }) => key === sectionKey)
  const taken = sectionKey !== from.sectionKey && target?.items.some(({ photoId }) => photoId === from.photoId)
  if (!item || !target || taken || beside === from.photoId) {
    return options
  }
  const lifted = withSection(options, from.sectionKey, (section) => ({ ...section, items: section.items.filter((other) => other !== item) }))
  return withSection(lifted, sectionKey, (section) => {
    const at = section.items.findIndex(({ photoId }) => photoId === beside)
    return { ...section, items: section.items.toSpliced(at < 0 ? section.items.length : at + (after ? 1 : 0), 0, item) }
  })
}

function sameName(section: DraftSection, name: string): boolean {
  return section.name.trim() === name.trim()
}

export function canMoveToOption(options: DraftOption[], from: PhotoPlace, target: DraftOption): boolean {
  const name = sectionAt(options, from)?.name ?? ''
  const section = target.sections.find((other) => sameName(other, name))
  return section ? !section.items.some(({ photoId }) => photoId === from.photoId) : target.sections.length < maxProposalSections
}

export type Moved = { options: DraftOption[]; place: PhotoPlace }

function movedTo(options: DraftOption[], from: PhotoPlace, optionKey: number, name: string): Moved {
  const target = options.find(({ key }) => key === optionKey)
  const known = target?.sections.find((section) => sameName(section, name))
  const section = known ?? blankSection(name.trim())
  const ready = known ? options : options.map((option) => (option.key === optionKey ? { ...option, sections: [...option.sections, section] } : option))
  return { options: photoDropped(ready, from, { sectionKey: section.key }), place: { optionKey, sectionKey: section.key, photoId: from.photoId } }
}

export function photoToOption(options: DraftOption[], from: PhotoPlace, optionKey: number): Moved {
  return movedTo(options, from, optionKey, sectionAt(options, from)?.name ?? '')
}

export function photoToNewSpace(options: DraftOption[], from: PhotoPlace, name: string): Moved {
  return movedTo(options, from, from.optionKey, name)
}

export function coverPlace(options: DraftOption[]): PhotoPlace | undefined {
  const photos = options.flatMap((option) => option.sections.flatMap((section) => section.items.map((item) => ({ item, place: { optionKey: option.key, sectionKey: section.key, photoId: item.photoId } }))))
  return (photos.find(({ item }) => item.cover) ?? photos[0])?.place
}

export function samePlace(a: PhotoPlace | undefined, b: PhotoPlace): boolean {
  return a?.sectionKey === b.sectionKey && a.photoId === b.photoId
}

export function withCover(options: DraftOption[], place: PhotoPlace): DraftOption[] {
  return options.map((option) => ({
    ...option,
    sections: option.sections.map((section) => ({
      ...section,
      items: section.items.map((item) => ({ ...item, cover: (section.key === place.sectionKey && item.photoId === place.photoId) || undefined })),
    })),
  }))
}

export function photoIdsOf(options: DraftOption[]): number[] {
  return options.flatMap(({ sections }) => sections.flatMap(({ items }) => items.map(({ photoId }) => photoId)))
}

export type SpacePhotos = { room: string; items: ProposalItemInput[]; colors: ProposalColor[] }

export function spaceLabel(room: string): string {
  return roomLabel(room) || overall
}

const roomOrder = ['', ...inspirationRooms.map(({ key }) => key)]

export function bySpace<T>(photos: T[], roomOf: (photo: T) => string): { room: string; photos: T[] }[] {
  return roomOrder.map((room) => ({ room, photos: photos.filter((photo) => (roomOrder.includes(roomOf(photo)) ? roomOf(photo) : '') === room) })).filter((space) => space.photos.length > 0)
}

export function spacesText(spaces: { room: string; photos: unknown[] }[]): string {
  return spaces.map(({ room, photos }) => `${spaceLabel(room)} ${photos.length}`).join('、')
}

function isSpace(section: DraftSection, room: string): boolean {
  return sameName(section, spaceLabel(room)) || (room !== '' && roomOfSpace(section.name) === room)
}

function placeInOrder({ name }: DraftSection): number {
  const place = roomOrder.findIndex((room) => name.trim() === spaceLabel(room) || (room !== '' && roomOfSpace(name) === room))
  return place < 0 ? roomOrder.length : place
}

function withPhotos(section: DraftSection, { items, colors }: SpacePhotos): DraftSection {
  return { ...section, items: [...section.items, ...items], colors: section.colors.length > 0 ? section.colors : colors }
}

export function withLikedPhotos(option: DraftOption, spaces: SpacePhotos[]): DraftOption {
  const wasEmpty = !option.sections.some(sectionHasContent)
  const placed = photoIdsOf([option])
  let sections = option.sections.filter((section) => sectionHasContent(section) || !sameName(section, overall) || spaces.some(({ room }) => room === ''))
  for (const space of spaces) {
    const fresh = { ...space, items: space.items.filter(({ photoId }) => !placed.includes(photoId)) }
    const known = sections.find((section) => isSpace(section, space.room)) ?? (sections.length >= maxProposalSections ? sections[0] : undefined)
    if (fresh.items.length > 0) {
      sections = known ? sections.map((section) => (section === known ? withPhotos(section, fresh) : section)) : [...sections, withPhotos(blankSection(spaceLabel(space.room)), fresh)]
    }
  }
  return { ...option, sections: wasEmpty ? sections.toSorted((a, b) => placeInOrder(a) - placeInOrder(b)) : sections }
}
