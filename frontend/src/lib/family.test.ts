import { afterEach, describe, expect, it } from 'vitest'
import type { FamilyOpinion, Selection } from '../api/types.ts'
import { cleanMember, familyComments, familyInvitation, loadFamilyMember, memberChoices, photoOpinion, proposalDifferences, proposalOpinion, proposalSummaries, saveFamilyMember, selectionDifferences, selectionOpinion, toggledOpinion, withComment, withPhotoMarks } from './family.ts'
import { answeredItems } from './selectionAnswers.ts'
import { draftGroups } from './selections.ts'

const at = '2026-12-25T01:00:00Z'
const option = (id: number, item: string) => ({ id, location: '浴室', item, spec: `款式 ${id}`, status: 'draft', fingerprint: `${item}-1` }) as Selection
const likes = (member: string, selectionId: number): FamilyOpinion => ({ member, selectionId, reaction: 'like', at })
const groups = draftGroups([option(1, '壁磚'), option(2, '壁磚'), option(3, '地磚')])
const pick = (id: number) => answeredItems(groups, { [groups.find(({ options }) => options.some((one) => one.id === id))!.key]: { pick: id, none: false, comment: '' } })

describe('family opinions', () => {
  afterEach(() => localStorage.clear())

  it('remembers who this phone belongs to for one link only', () => {
    saveFamilyMember('a', '太太')
    expect(loadFamilyMember('a')).toBe('太太')
    expect(loadFamilyMember('b')).toBe('')
    expect(cleanMember('  大 \n 姊姊  ')).toBe('大 姊姊')
    expect(cleanMember('一二三四五六七八九十一二三')).toHaveLength(12)
  })

  it('offers the names already used on the link first', () => {
    expect(memberChoices([likes('奶奶', 1), likes('太太', 1)], '')).toEqual(['太太', '奶奶', '先生', '爸爸', '媽媽'])
  })

  it('says who likes what only when someone likes another option than the one being sent', () => {
    const opinions = [likes('先生', 2), likes('太太', 1)]
    expect(selectionDifferences(pick(2), opinions)).toEqual(['浴室・壁磚：先生喜歡選項 B，太太喜歡選項 A'])
    expect(selectionDifferences(pick(2), [likes('先生', 2), likes('太太', 1), likes('太太', 2)])).toEqual([])
    expect(selectionDifferences(pick(2), [...opinions, likes('媽媽', 1)])).toEqual(['浴室・壁磚：先生喜歡選項 B，太太、媽媽喜歡選項 A'])
    expect(selectionDifferences(pick(3), opinions)).toEqual([])
    expect(selectionDifferences([], opinions)).toEqual([])
  })

  it('warns when everything is turned down although someone likes it', () => {
    const none = answeredItems(groups, { [groups[1].key]: { none: true, comment: '' } })
    expect(selectionDifferences(none, [likes('媽媽', 3)])).toEqual(['浴室・地磚：媽媽喜歡這一款'])
  })

  it('sends the whole opinion of one item, without the other items or people', () => {
    let opinions = [likes('先生', 2), likes('太太', 3)]
    opinions = toggledOpinion(opinions, '太太', { selectionId: 1 })
    opinions = withComment(opinions, '太太', [1, 2], { selectionId: 1 }, '好清')
    expect(selectionOpinion(opinions, '太太', groups[0])).toEqual({ member: '太太', seen: '壁磚-1', liked: [1], comment: '好清' })
    opinions = toggledOpinion(opinions, '太太', { selectionId: 1 })
    opinions = withComment(opinions, '太太', [1, 2], { selectionId: 1 }, '')
    expect(selectionOpinion(opinions, '太太', groups[0])).toEqual({ member: '太太', seen: '壁磚-1', liked: [], comment: '' })
    expect(familyComments(opinions, [1, 2])).toEqual([])
  })

  it('keeps one mark per photo and lets the marks of this phone win', () => {
    const before: FamilyOpinion[] = [{ member: '太太', itemId: 5, reaction: 'like', at }, { member: '太太', itemId: 6, reaction: 'like', at }, { member: '先生', itemId: 5, reaction: 'like', at }]
    const merged = withPhotoMarks(before, '太太', { 5: 'dislike' })
    expect(proposalOpinion(merged, '太太').reactions).toEqual([{ itemId: 5, reaction: 'dislike' }, { itemId: 6, reaction: 'like' }])
    expect(photoOpinion(merged, 5)).toBe('先生喜歡，太太不要')
    expect(photoOpinion(merged, 5, '太太')).toBe('先生喜歡')
    expect(toggledOpinion(merged, '太太', { itemId: 5 }, 'dislike').some(({ member, itemId }) => member === '太太' && itemId === 5)).toBe(false)
  })

  it('sums up a proposal per person and says where the family differs', () => {
    const options = [{ id: 1, name: '方案 A' }, { id: 2, name: '方案 B' }]
    const opinions: FamilyOpinion[] = [
      { member: '先生', optionId: 2, reaction: 'like', at }, { member: '先生', itemId: 5, reaction: 'dislike', at },
      { member: '太太', optionId: 1, reaction: 'like', at }, { member: '太太', itemId: 5, reaction: 'like', at }, { member: '太太', comment: '想要亮一點', at },
    ]
    expect(proposalDifferences(options, 1, opinions)).toEqual(['先生喜歡「方案 B」，太太喜歡「方案 A」', '有 1 張照片，有人喜歡、有人不要'])
    expect(proposalSummaries(options, opinions)).toEqual([
      { member: '先生', says: '喜歡「方案 B」，照片不要 1 張', comment: '' },
      { member: '太太', says: '喜歡「方案 A」，照片喜歡 1 張', comment: '想要亮一點' },
    ])
  })

  it('invites the family with the link and nothing about the case', () => {
    expect(familyInvitation('tok', '家裡的選材要決定了')).toBe(`家裡的選材要決定了，你喜歡哪個？打開後先點你是誰，再按「喜歡」，我們看過彼此的再一起決定：\n${window.location.origin}/s/tok`)
  })
})
