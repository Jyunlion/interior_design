import type { Proposal, ProposalItem } from '../api/types.ts'
import { isGenericTitle } from './proposalCaptions.ts'
import { chosenOption } from './proposals.ts'

export type ProposalMaterial = ProposalItem & { section: string; label: string }

export function chosenMaterials(proposal: Pick<Proposal, 'options'>): ProposalMaterial[] {
  const chosen = chosenOption(proposal.options)
  return (chosen?.sections ?? []).flatMap((section) =>
    section.items.map((item, index) => ({ ...item, section: section.name, label: item.title || `${section.name || chosen?.name}照片 ${index + 1}` })),
  )
}

function namesAMaterial(title: string): boolean {
  return title !== '' && !isGenericTitle(title)
}

export function likelyMaterial({ title, reaction }: Pick<ProposalItem, 'title' | 'reaction'>): boolean {
  return reaction === 'like' || (reaction === '' && namesAMaterial(title))
}

export function pretickedMaterial({ title, reaction }: Pick<ProposalItem, 'title' | 'reaction'>): boolean {
  return reaction === 'like' && namesAMaterial(title)
}
