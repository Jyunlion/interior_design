import type { MarkSpot } from './photoMark.ts'
import type { ProposalItem, ProposalOption, ProposalSection } from '../api/types.ts'
import { photoRows } from './photoRhythm.ts'
import { captionOf, isGenericTitle } from './proposalCaptions.ts'
import { chosenOption } from './proposals.ts'
import { firstPhoto } from './proposalSlides.ts'

export type SpreadPhoto = { item: ProposalItem; label: string; title: string; spec: string; place: string; mark?: MarkSpot }

export type Spread = { section: ProposalSection; lead?: SpreadPhoto; rows: SpreadPhoto[][]; samples: SpreadPhoto[] }

export function coverPhoto(options: ProposalOption[]): ProposalItem | undefined {
  const chosen = chosenOption(options)
  const firsts = options.flatMap((option) => firstPhoto(option) ?? [])
  return (chosen && firstPhoto(chosen)) ?? firsts.find(({ cover }) => cover) ?? firsts[0]
}

export function photoLabel(item: ProposalItem, section: ProposalSection, option: ProposalOption): string {
  return (!isGenericTitle(item.title) && item.title) || `${section.name || option.name}照片 ${section.items.indexOf(item) + 1}`
}

export function isSample({ item: { title, spec } }: SpreadPhoto): boolean {
  return spec !== '' && title !== '' && !isGenericTitle(title)
}

function coverComesSecond(photos: SpreadPhoto[], coverId: number | undefined): SpreadPhoto[] {
  const [first, second, ...others] = photos
  return second && first.item.id === coverId ? [second, first, ...others] : photos
}

export function spreadOf(section: ProposalSection, option: ProposalOption, coverId?: number): Spread {
  const place = [option.name, section.name].filter(Boolean).join('　')
  const all = section.items.map((item): SpreadPhoto => ({ item, label: photoLabel(item, section, option), place, ...captionOf(item, section) }))
  const scenes = all.filter((photo) => !isSample(photo))
  const [lead, ...rest] = coverComesSecond(scenes.length > 0 ? scenes : all.slice(0, 1), coverId)
  return { section, lead, rows: photoRows(rest), samples: all.filter((photo) => isSample(photo) && photo !== lead) }
}

export function photosInOrder(options: ProposalOption[], coverId?: number): SpreadPhoto[] {
  return options.flatMap((option) =>
    option.sections.flatMap((section) => {
      const { lead, rows, samples } = spreadOf(section, option, coverId)
      return [...(lead ? [lead] : []), ...rows.flat(), ...samples]
    }),
  )
}

export type Shape = 'lead' | 'wide' | 'half' | 'tall' | 'small' | 'sample'

export const fullWidth: Shape[] = ['lead', 'wide']
export const largeImage: Shape[] = [...fullWidth, 'tall']

export function shapeInRow(row: SpreadPhoto[], index: number): Shape {
  if (row.length === 3) {
    return index === 0 ? 'tall' : 'small'
  }
  return row.length === 2 ? 'half' : 'wide'
}
