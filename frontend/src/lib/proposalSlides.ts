import type { Proposal, ProposalItem, ProposalOption, ProposalSection } from '../api/types.ts'
import { shownOptionName } from './proposals.ts'

export type SpaceSide = { option: ProposalOption; section: ProposalSection | undefined }

export type SharedSpace = { name: string; sides: SpaceSide[] }

export type Slide =
  | { kind: 'cover' }
  | { kind: 'space'; option: ProposalOption; section: ProposalSection; item?: ProposalItem; photo: number; opensOption: boolean }
  | { kind: 'compare'; space: SharedSpace }
  | { kind: 'choose' }

export type Chapter = { label: string; at: number }

function hasContent({ items, colors, description }: ProposalSection): boolean {
  return items.length > 0 || colors.length > 0 || description.trim() !== ''
}

export function spacesOf(options: ProposalOption[]): SharedSpace[] {
  const names = new Set(options.flatMap(({ sections }) => sections.filter(hasContent).map(({ name }) => name.trim())))
  return [...names].map((name) => ({
    name,
    sides: options.map((option) => ({ option, section: option.sections.find((section) => section.name.trim() === name && hasContent(section)) })),
  }))
}

function comparableSpaces(options: ProposalOption[]): SharedSpace[] {
  return spacesOf(options)
    .map(({ name, sides }) => ({ name, sides: sides.filter(({ section }) => section && (section.items.length > 0 || section.colors.length > 0)) }))
    .filter(({ name, sides }) => name && sides.length > 1)
}

function optionSlides(option: ProposalOption): Slide[] {
  return option.sections.filter(hasContent).flatMap((section, place) => {
    const items = section.items.length > 0 ? section.items : [undefined]
    return items.map((item, index): Slide => ({ kind: 'space', option, section, item, photo: index + 1, opensOption: place === 0 && index === 0 }))
  })
}

export function proposalSlides({ options }: Pick<Proposal, 'options'>): Slide[] {
  return [{ kind: 'cover' }, ...options.flatMap(optionSlides), ...comparableSpaces(options).map((space): Slide => ({ kind: 'compare', space })), { kind: 'choose' }]
}

export function chooseLabel({ options }: Pick<Proposal, 'options'>): string {
  return options.length > 1 ? '選方案' : '決定方向'
}

export function slideTitle(slide: Slide, proposal: Pick<Proposal, 'title' | 'options'>): string {
  switch (slide.kind) {
    case 'cover':
      return proposal.title
    case 'space':
      return [shownOptionName(slide.option.name, proposal.options.length === 1), slide.section.name].filter(Boolean).join('　') || proposal.title
    case 'compare':
      return `${slide.space.name}比較`
    case 'choose':
      return chooseLabel(proposal)
  }
}

export function chapters(slides: Slide[], proposal: Pick<Proposal, 'title' | 'options'>): Chapter[] {
  const listed: Chapter[] = []
  slides.forEach((slide, at) => {
    const label = slide.kind === 'cover' ? '封面' : slideTitle(slide, proposal)
    if (slide.kind !== 'space' || slide.photo === 1) {
      listed.push({ label, at })
    }
  })
  return listed
}

export function withReaction(proposal: Proposal, itemId: number, reaction: ProposalItem['reaction']): Proposal {
  return {
    ...proposal,
    options: proposal.options.map((option) => ({
      ...option,
      sections: option.sections.map((section) => ({
        ...section,
        items: section.items.map((item) => (item.id === itemId ? { ...item, reaction, reactionInPerson: reaction !== '' } : item)),
      })),
    })),
  }
}

export function itemReaction(proposal: Pick<Proposal, 'options'>, itemId: number): Pick<ProposalItem, 'reaction' | 'reactionInPerson'> | undefined {
  return proposal.options.flatMap(({ sections }) => sections).flatMap(({ items }) => items).find(({ id }) => id === itemId)
}

export function firstPhoto(option: ProposalOption): ProposalItem | undefined {
  const items = option.sections.flatMap((section) => section.items)
  return items.find(({ cover }) => cover) ?? items[0]
}

export function presentPath(proposalId: number): string {
  return `/proposals/${proposalId}/present`
}
