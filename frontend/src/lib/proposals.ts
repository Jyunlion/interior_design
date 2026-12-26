import type { Proposal, ProposalColor, ProposalInput, ProposalItemInput, ProposalOption, ProposalReaction, ProposalRevision, ProposalSection } from '../api/types.ts'
import type { MessageCase } from './myWords.ts'
import { toCaseClient } from './myWords.ts'
import { optionLetter } from './format.ts'

export const maxProposalOptions = 5
export const maxProposalSections = 12
export const maxProposalColors = 12
export const maxProposalPhotos = 150

export const defaultProposalTitle = '設計提案'

export const sectionNames = ['整體風格', '客廳', '餐廳', '廚房', '主臥', '次臥', '浴室', '玄關'] as const

export const presetColors: ProposalColor[] = [
  { name: '暖白', hex: '#f3eee4' },
  { name: '奶茶', hex: '#d5c3ab' },
  { name: '橡木', hex: '#c8a27a' },
  { name: '胡桃木', hex: '#6b4a32' },
  { name: '淺灰', hex: '#cfd0cc' },
  { name: '水泥灰', hex: '#8d9190' },
  { name: '霧藍', hex: '#8ca3b3' },
  { name: '墨綠', hex: '#34544a' },
  { name: '磚紅', hex: '#a4553c' },
  { name: '霧黑', hex: '#2b2b2b' },
]

export type DraftSection = { key: number; name: string; description: string; colors: ProposalColor[]; items: ProposalItemInput[] }

export type DraftOption = { key: number; name: string; description: string; sections: DraftSection[] }

export type ProposalDraft = { title: string; designerNote: string; options: DraftOption[] }

export type ProposalLocation = { putLikedPhotos?: boolean }

let lastKey = 0

function nextKey(): number {
  lastKey += 1
  return lastKey
}

export function blankSection(name = ''): DraftSection {
  return { key: nextKey(), name, description: '', colors: [], items: [] }
}

export function nextOptionName(options: Pick<DraftOption, 'name'>[]): string {
  const used = new Set(options.map((option) => option.name.trim()))
  for (let index = 0; index < options.length; index++) {
    const name = `方案 ${optionLetter(index)}`
    if (!used.has(name)) {
      return name
    }
  }
  return `方案 ${optionLetter(options.length)}`
}

export function blankOption(options: DraftOption[]): DraftOption {
  return { key: nextKey(), name: nextOptionName(options), description: '', sections: [blankSection(sectionNames[0])] }
}

export function copiedOption(source: DraftOption, options: DraftOption[]): DraftOption {
  return {
    ...source,
    key: nextKey(),
    name: nextOptionName(options),
    sections: source.sections.map((section) => ({
      ...section,
      key: nextKey(),
      colors: section.colors.map((color) => ({ ...color })),
      items: section.items.map(({ photoId, title, spec }) => ({ photoId, title, spec })),
    })),
  }
}

export function starterProposal(): ProposalInput {
  return toProposalInput({ title: defaultProposalTitle, designerNote: '', options: [blankOption([])] })
}

export function toProposalDraft(proposal: Proposal): ProposalDraft {
  return {
    title: proposal.title,
    designerNote: proposal.designerNote ?? '',
    options: proposal.options.map((option) => ({
      key: nextKey(),
      name: option.name,
      description: option.description,
      sections: option.sections.map((section) => ({
        key: nextKey(),
        name: section.name,
        description: section.description,
        colors: section.colors,
        items: section.items.map(({ photoId, title, spec, reaction, cover }) => ({ photoId, title, spec, ...(reaction && { reaction }), ...(cover && { cover }) })),
      })),
    })),
  }
}

export function toProposalInput(draft: ProposalDraft): ProposalInput {
  return {
    title: draft.title.trim() || defaultProposalTitle,
    designerNote: draft.designerNote,
    options: draft.options.map(({ name, description, sections }) => ({
      name,
      description,
      sections: sections.map((section) => ({ name: section.name, description: section.description, colors: section.colors, items: section.items })),
    })),
  }
}

export function sectionHasContent(section: DraftSection): boolean {
  return section.items.length > 0 || section.colors.length > 0 || section.description.trim() !== ''
}

export function emptyOption(draft: Pick<ProposalDraft, 'options'>): DraftOption | undefined {
  return draft.options.find((option) => !option.sections.some(sectionHasContent))
}

export function previewOptions(draft: Pick<ProposalDraft, 'options'>): ProposalOption[] {
  let itemId = 0
  return draft.options.map((option, optionIndex) => ({
    id: option.key,
    name: option.name.trim() || `方案 ${optionLetter(optionIndex)}`,
    description: option.description,
    chosen: false,
    sections: option.sections.filter(sectionHasContent).map((section): ProposalSection => ({
      id: section.key,
      name: section.name,
      description: section.description,
      colors: section.colors,
      items: section.items.map((item) => ({ ...item, id: ++itemId, reaction: '' })),
    })),
  }))
}

export const reactionLabels: Record<ProposalReaction, string> = { like: '喜歡', dislike: '不要' }

export const reactions: ProposalReaction[] = ['like', 'dislike']

export function reactionSummary(options: ProposalOption[]): string {
  const reactions = options.flatMap((option) => option.sections.flatMap((section) => section.items.map((item) => item.reaction)))
  const liked = reactions.filter((reaction) => reaction === 'like').length
  const disliked = reactions.filter((reaction) => reaction === 'dislike').length
  return [liked > 0 && `喜歡 ${liked} 張`, disliked > 0 && `不要 ${disliked} 張`].filter(Boolean).join('、')
}

export type RepliedPhoto = { photoId: number; title: string; place: string }

export function repliedPhotos(options: ProposalOption[], reaction: ProposalReaction): RepliedPhoto[] {
  return options.flatMap((option) =>
    option.sections.flatMap((section) =>
      section.items
        .filter((item) => item.reaction === reaction)
        .map((item) => ({ photoId: item.photoId, title: item.title, place: [options.length > 1 && option.name, section.name].filter(Boolean).join('・') })),
    ),
  )
}

export function repliedAt({ confirmedAt, askedAt }: Pick<Proposal, 'confirmedAt' | 'askedAt'>): string | null {
  return confirmedAt ?? askedAt
}

export const noneFits = -1

export const noneFitsLabel = '都不要，想再調整'

export const askAgainLabel = '還要再調整'

export const changeReasons = ['整體風格', '顏色', '材質', '家具', '收納'] as const

export const maxReplyComment = 900

export function changeComment(reasons: string[], comment: string): string {
  const picked = changeReasons.filter((reason) => reasons.includes(reason))
  return [picked.length > 0 && `想調整：${picked.join('、')}`, comment.trim()].filter(Boolean).join('\n')
}

export function previousReply(proposals: Proposal[], draft: Pick<Proposal, 'groupId' | 'version'>, spokenOn: ReadonlySet<number> = new Set()): Proposal | null {
  const replied = proposals.filter((other) => other.groupId === draft.groupId && other.version < draft.version && (repliedAt(other) || hasInPersonNotes(other) || spokenOn.has(other.id)))
  return replied.toSorted((a, b) => b.version - a.version)[0] ?? null
}

export function proposalOptionAnchor(option: Pick<ProposalOption, 'id'>): string {
  return `proposal-option-${option.id}`
}

export function chosenOption(options: ProposalOption[]): ProposalOption | undefined {
  return options.find((option) => option.chosen) ?? options.find((option) => option.chosenInPerson)
}

export function decidedInPerson({ status, inPersonAt }: Pick<Proposal, 'status' | 'inPersonAt'>): boolean {
  return status === 'sent' && Boolean(inPersonAt)
}

export function hasInPersonNotes({ inPersonAt, options }: Pick<Proposal, 'inPersonAt' | 'options'>): boolean {
  return Boolean(inPersonAt) || options.some(({ sections }) => sections.some(({ items }) => items.some(({ reactionInPerson }) => reactionInPerson)))
}

const unnamedOption = /^方案 [A-Z]$/

export function shownOptionName(name: string, single: boolean): string {
  return single && unnamedOption.test(name) ? '' : name
}

export function choiceText(name: string, single: boolean): string {
  const shown = shownOptionName(name, single)
  return shown ? `選了「${shown}」` : '同意照這個方向'
}

export function chosenText({ options }: Pick<Proposal, 'options'>): string {
  return choiceText(chosenOption(options)?.name ?? '', options.length === 1)
}

export function revisionCountText({ number, included }: ProposalRevision): string {
  return `第 ${number} 次修改，委託單${included > 0 ? `包含 ${included} 次` : '不含修改'}`
}

export function proposalMessage(caseData: MessageCase, proposal: Pick<Proposal, 'title' | 'version' | 'options' | 'revision' | 'status' | 'inPersonAt'>): string {
  if (decidedInPerson(proposal)) {
    return toCaseClient(caseData, `「${caseData.name}」的${proposal.title}，當面看的時候${chosenText(proposal)}，請點連結再確認一次：`)
  }
  const count = proposal.options.length
  const revised = `${proposal.version > 1 ? '更新好了' : '整理好了'}${proposal.revision ? `（${revisionCountText(proposal.revision)}）` : ''}`
  const ask = count > 1 ? `有 ${count} 個方案，請點連結看看，選一個喜歡的方向` : '請點連結看看這個方向合不合您的喜好'
  return toCaseClient(caseData, `「${caseData.name}」的${proposal.title}${revised}，${ask}，照片也可以直接標喜歡或不要；都不合適，在連結裡選「${count > 1 ? noneFitsLabel : askAgainLabel}」就好：`)
}

export function newestVersions(proposals: Proposal[]): { latest: Proposal; older: Proposal[] }[] {
  const groups = new Map<number, Proposal[]>()
  for (const proposal of proposals) {
    groups.set(proposal.groupId, [...(groups.get(proposal.groupId) ?? []), proposal])
  }
  return [...groups.values()].map((versions) => {
    const [latest, ...older] = versions.toSorted((a, b) => b.version - a.version)
    return { latest, older }
  })
}
