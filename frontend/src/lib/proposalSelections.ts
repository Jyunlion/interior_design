import type { Proposal, ProposalItem } from '../api/types.ts'

export type ProposalMaterial = ProposalItem & { section: string; label: string }

export function chosenMaterials(proposal: Pick<Proposal, 'options'>): ProposalMaterial[] {
  const chosen = proposal.options.find((option) => option.chosen)
  return (chosen?.sections ?? []).flatMap((section) =>
    section.items.map((item, index) => ({ ...item, section: section.name, label: item.title || `${section.name || chosen?.name}照片 ${index + 1}` })),
  )
}

export function likelyMaterial({ title, reaction }: Pick<ProposalItem, 'title' | 'reaction'>): boolean {
  return reaction === 'like' || (reaction === '' && title !== '')
}

export function pretickedMaterial({ title, reaction }: Pick<ProposalItem, 'title' | 'reaction'>): boolean {
  return reaction === 'like' && title !== ''
}
