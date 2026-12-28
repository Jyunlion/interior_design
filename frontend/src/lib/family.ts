import type { FamilyOpinion, ProposalOpinionInput, ProposalReaction, SelectionOpinionInput } from '../api/types.ts'
import type { AnsweredItem } from './selectionAnswers.ts'
import type { SelectionGroup } from './selections.ts'
import { shareUrlAt } from './share.ts'
import { optionLetter } from './format.ts'

export const familyPresets = ['先生', '太太', '爸爸', '媽媽'] as const
export const maxFamilyMember = 12
export const maxFamilyComment = 100

const keyPrefix = 'familyMember:'

export type Subject = Pick<FamilyOpinion, 'selectionId' | 'proposalId' | 'optionId' | 'itemId'>
type Words = Pick<FamilyOpinion, 'reaction' | 'comment'>

export function cleanMember(name: string): string {
  return [...name.trim().replace(/\s+/g, ' ')].slice(0, maxFamilyMember).join('')
}

export function loadFamilyMember(token: string): string {
  try {
    return cleanMember(localStorage.getItem(keyPrefix + token) ?? '')
  } catch {
    return ''
  }
}

export function saveFamilyMember(token: string, member: string): void {
  try {
    localStorage.setItem(keyPrefix + token, member)
  } catch {
    return
  }
}

function inOrder(names: string[]): string[] {
  const place = (name: string) => {
    const index = familyPresets.findIndex((preset) => preset === name)
    return index < 0 ? familyPresets.length : index
  }
  return [...new Set(names)].sort((a, b) => place(a) - place(b) || a.localeCompare(b, 'zh-Hant'))
}

export function familyMembers(opinions: FamilyOpinion[]): string[] {
  return inOrder(opinions.map(({ member }) => member))
}

export function memberChoices(opinions: FamilyOpinion[], member: string): string[] {
  const used = familyMembers(opinions)
  return [...new Set([...used, member, ...familyPresets])].filter(Boolean)
}

function sameSubject(opinion: FamilyOpinion, { selectionId, optionId, itemId }: Subject): boolean {
  return opinion.selectionId === selectionId && opinion.optionId === optionId && opinion.itemId === itemId
}

export function whoSaid(opinions: FamilyOpinion[], subject: Subject, reaction: ProposalReaction = 'like'): string[] {
  return inOrder(opinions.filter((opinion) => opinion.reaction === reaction && sameSubject(opinion, subject)).map(({ member }) => member))
}

export function likedBy(names: string[]): string {
  return names.length > 0 ? `${names.join('、')}喜歡` : ''
}

export function photoOpinion(opinions: FamilyOpinion[], itemId: number, except = ''): string {
  const others = opinions.filter(({ member }) => member !== except)
  const disliked = whoSaid(others, { itemId }, 'dislike')
  return [likedBy(whoSaid(others, { itemId })), disliked.length > 0 && `${disliked.join('、')}不要`].filter(Boolean).join('，')
}

export function toggledOpinion(opinions: FamilyOpinion[], member: string, subject: Subject, reaction: ProposalReaction = 'like'): FamilyOpinion[] {
  const isMine = (opinion: FamilyOpinion) => opinion.member === member && Boolean(opinion.reaction) && sameSubject(opinion, subject)
  const wasSaid = opinions.some((opinion) => isMine(opinion) && opinion.reaction === reaction)
  const others = opinions.filter((opinion) => !isMine(opinion))
  return wasSaid ? others : [...others, said(member, subject, { reaction })]
}

export function withComment(opinions: FamilyOpinion[], member: string, places: number[], subject: Subject, comment: string): FamilyOpinion[] {
  const others = opinions.filter((opinion) => !(opinion.member === member && opinion.comment && isAt(opinion, places)))
  return comment ? [...others, said(member, subject, { comment })] : others
}

function said(member: string, subject: Subject, words: Words): FamilyOpinion {
  return { member, ...subject, ...words, at: new Date().toISOString() }
}

function isAt(opinion: FamilyOpinion, selectionIds: number[]): boolean {
  return opinion.selectionId === undefined || selectionIds.includes(opinion.selectionId)
}

export type FamilyComment = { member: string; comment: string }

export function familyComments(opinions: FamilyOpinion[], selectionIds: number[] = []): FamilyComment[] {
  const comments = opinions.flatMap((opinion) => (opinion.comment && isAt(opinion, selectionIds) ? [{ member: opinion.member, comment: opinion.comment }] : []))
  return inOrder(comments.map(({ member }) => member)).flatMap((member) => comments.filter((one) => one.member === member))
}

export function commentOf(opinions: FamilyOpinion[], member: string, selectionIds: number[] = []): string {
  return familyComments(opinions, selectionIds).find((one) => one.member === member)?.comment ?? ''
}

export function photoMarksOf(opinions: FamilyOpinion[], member: string): Record<string, ProposalReaction> {
  return Object.fromEntries(opinions.flatMap((opinion) => (opinion.member === member && opinion.itemId && opinion.reaction ? [[opinion.itemId, opinion.reaction]] : [])))
}

export function withPhotoMarks(opinions: FamilyOpinion[], member: string, marks: Record<string, ProposalReaction>): FamilyOpinion[] {
  const others = opinions.filter((opinion) => !(opinion.member === member && opinion.itemId && marks[opinion.itemId]))
  return [...others, ...Object.entries(marks).map(([itemId, reaction]) => said(member, { itemId: Number(itemId) }, { reaction }))]
}

export function selectionOpinion(opinions: FamilyOpinion[], member: string, { options }: SelectionGroup): SelectionOpinionInput {
  const ids = options.map(({ id }) => id)
  return {
    member,
    seen: options[0].fingerprint ?? '',
    liked: ids.filter((selectionId) => whoSaid(opinions, { selectionId }).includes(member)),
    comment: commentOf(opinions, member, ids),
  }
}

export function proposalOpinion(opinions: FamilyOpinion[], member: string): ProposalOpinionInput {
  return {
    member,
    liked: opinions.flatMap((opinion) => (opinion.member === member && opinion.optionId ? [opinion.optionId] : [])),
    reactions: Object.entries(photoMarksOf(opinions, member)).map(([itemId, reaction]) => ({ itemId: Number(itemId), reaction })),
    comment: commentOf(opinions, member),
  }
}

type Choice = { subject: Subject; name: string }

function differing(opinions: FamilyOpinion[], choices: Choice[], picked: Choice | undefined): string {
  const likes = choices.map((choice) => ({ choice, names: whoSaid(opinions, choice.subject) }))
  const members = inOrder(likes.flatMap(({ names }) => names))
  const pleased = likes.find(({ choice }) => choice === picked)?.names ?? []
  if (members.every((member) => pleased.includes(member))) {
    return ''
  }
  const agreeing = new Map<string, string[]>()
  for (const member of members) {
    const liked = likes.filter(({ names }) => names.includes(member)).map(({ choice }) => choice.name).join('、')
    agreeing.set(liked, [...(agreeing.get(liked) ?? []), member])
  }
  return [...agreeing].map(([liked, names]) => `${likedBy(names)}${liked}`).join('，')
}

export function selectionDifferences(items: AnsweredItem[], opinions: FamilyOpinion[]): string[] {
  return items.flatMap(({ group, picked }) => {
    const single = group.options.length === 1
    const choices = group.options.map(({ id }, index) => ({ subject: { selectionId: id }, name: single ? '這一款' : `選項 ${optionLetter(index)}` }))
    const line = differing(opinions, choices, choices.find(({ subject }) => subject.selectionId === picked?.id))
    return line ? [`${group.title}：${line}`] : []
  })
}

export function proposalDifferences(options: { id: number; name: string }[], pickedId: number, opinions: FamilyOpinion[]): string[] {
  const choices = options.map(({ id, name }) => ({ subject: { optionId: id }, name: `「${name}」` }))
  const photos = new Set(opinions.flatMap(({ itemId }) => itemId ?? []))
  const split = [...photos].filter((itemId) => whoSaid(opinions, { itemId }).length > 0 && whoSaid(opinions, { itemId }, 'dislike').length > 0).length
  return [differing(opinions, choices, choices.find(({ subject }) => subject.optionId === pickedId)), split > 0 ? `有 ${split} 張照片，有人喜歡、有人不要` : ''].filter(Boolean)
}

export type MemberSummary = { member: string; says: string; comment: string }

export function proposalSummaries(options: { id: number; name: string }[], opinions: FamilyOpinion[]): MemberSummary[] {
  return familyMembers(opinions).map((member) => {
    const liked = options.filter(({ id }) => whoSaid(opinions, { optionId: id }).includes(member)).map(({ name }) => `「${name}」`)
    const marks = Object.values(photoMarksOf(opinions, member))
    const count = (reaction: ProposalReaction) => marks.filter((mark) => mark === reaction).length
    const says = [liked.length > 0 && `喜歡${liked.join('、')}`, count('like') > 0 && `照片喜歡 ${count('like')} 張`, count('dislike') > 0 && `照片不要 ${count('dislike')} 張`]
    return { member, says: says.filter(Boolean).join('，'), comment: commentOf(opinions, member) }
  })
}

export function familyInvitation(token: string, what: string, place = ''): string {
  return `${what}，你喜歡哪個？打開後先點你是誰，再按「喜歡」，我們看過彼此的再一起決定：\n${shareUrlAt(token, place)}`
}
