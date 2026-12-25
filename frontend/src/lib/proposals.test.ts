import { describe, expect, it } from 'vitest'
import type { Proposal, ProposalOption } from '../api/types.ts'
import {
  previousReply,
  blankOption,
  copiedOption,
  emptyOption,
  newestVersions,
  nextOptionName,
  previewOptions,
  proposalMessage,
  reactionSummary,
  starterProposal,
  toProposalInput,
} from './proposals.ts'
import { movedEarlier } from './movedEarlier.ts'

const option: ProposalOption = {
  id: 1,
  name: '方案 A',
  description: '',
  chosen: false,
  sections: [
    {
      id: 2,
      name: '客廳',
      description: '',
      colors: [],
      items: [
        { id: 3, photoId: 30, title: '', spec: '', reaction: 'like' },
        { id: 4, photoId: 40, title: '', spec: '', reaction: 'dislike' },
        { id: 5, photoId: 50, title: '', spec: '', reaction: 'like' },
      ],
    },
  ],
}

function proposal(change: Partial<Proposal>): Proposal {
  return {
    id: 1, caseId: 1, groupId: 1, version: 1, title: '設計提案', status: 'draft', createdAt: '', updatedAt: '', sentAt: null,
    confirmedAt: null, confirmedBy: '', askedAt: null, askedBy: '', comment: '', superseded: false, options: [option], ...change,
  }
}

describe('proposals', () => {
  it('starts with one option and one section so photos can be added at once', () => {
    expect(starterProposal()).toEqual({
      title: '設計提案',
      designerNote: '',
      options: [{ name: '方案 A', description: '', sections: [{ name: '整體風格', description: '', colors: [], items: [] }] }],
    })
  })

  it('names the next option with the first unused letter', () => {
    expect(nextOptionName([{ name: '方案 A' }, { name: '方案 C' }])).toBe('方案 B')
    expect(nextOptionName([{ name: '日式' }, { name: '方案 A' }])).toBe('方案 B')
    expect(nextOptionName([{ name: '方案 A' }, { name: '方案 B' }])).toBe('方案 C')
  })

  it('copies an option without sharing later edits', () => {
    const source = blankOption([])
    source.sections[0].items.push({ photoId: 7, title: '木地板', spec: '' })
    const copy = copiedOption(source, [source])
    copy.sections[0].items[0].title = '磁磚'
    expect(copy.name).toBe('方案 B')
    expect(copy.key).not.toBe(source.key)
    expect(copy.sections[0].key).not.toBe(source.sections[0].key)
    expect(source.sections[0].items[0].title).toBe('木地板')
  })

  it('falls back to a default title and sends no local keys', () => {
    const input = toProposalInput({ title: '  ', designerNote: '', options: [blankOption([])] })
    expect(input.title).toBe('設計提案')
    expect(input.options[0]).not.toHaveProperty('key')
    expect(input.options[0].sections[0]).not.toHaveProperty('key')
  })

  it('finds an option without content and hides empty sections in the preview', () => {
    const filled = blankOption([])
    filled.sections[0].description = '淺木色'
    const empty = blankOption([filled])
    const draft = { title: '', designerNote: '', options: [filled, empty] }
    expect(emptyOption(draft)?.key).toBe(empty.key)
    expect(emptyOption({ ...draft, options: [filled] })).toBeUndefined()
    expect(previewOptions(draft).map((shown) => shown.sections.length)).toEqual([1, 0])
  })

  it('moves an entry one place earlier', () => {
    expect(movedEarlier(['a', 'b', 'c'], 2)).toEqual(['a', 'c', 'b'])
    expect(movedEarlier(['a', 'b'], 0)).toEqual(['a', 'b'])
    expect(movedEarlier(['a', 'b'], -1)).toEqual(['a', 'b'])
  })

  it('counts what the client liked', () => {
    expect(reactionSummary([option])).toBe('喜歡 2 張、不要 1 張')
    expect(reactionSummary([])).toBe('')
  })

  it('writes the LINE text for one option, several options and a new version', () => {
    const caseData = { name: '王宅', clientName: '林小姐' }
    expect(proposalMessage(caseData, proposal({}))).toBe('林小姐您好，「王宅」的設計提案整理好了，請點連結看看這個方向合不合您的喜好，照片也可以直接標喜歡或不要；都不合適，在連結裡選「還要再調整」就好：')
    expect(proposalMessage(caseData, proposal({ version: 2, options: [option, option] }))).toContain('更新好了，有 2 個方案，請點連結看看，選一個喜歡的方向')
    expect(proposalMessage(caseData, proposal({ options: [option, option] }))).toContain('選「都不要，想再調整」就好：')
  })

  it('shows the newest reply on a draft, also when the client wanted none', () => {
    const chosen = proposal({ id: 1, version: 1, confirmedAt: '2026-12-20T00:00:00Z' })
    const asked = proposal({ id: 2, version: 2, status: 'asked', askedAt: '2026-12-21T00:00:00Z' })
    expect(previousReply([chosen, asked, proposal({ id: 3, version: 3 })], { groupId: 1, version: 3 })?.id).toBe(2)
    const spokenOn = proposal({ id: 3, version: 3 })
    expect(previousReply([asked, spokenOn], { groupId: 1, version: 4 }, new Set([3]))?.id).toBe(3)
  })

  it('states the revision count in the LINE text only when there is one', () => {
    const caseData = { name: '王宅', clientName: '林小姐' }
    expect(proposalMessage(caseData, proposal({ version: 4, revision: { number: 3, included: 2 } }))).toContain('更新好了（第 3 次修改，委託單包含 2 次），請點連結')
    expect(proposalMessage(caseData, proposal({ version: 2, revision: { number: 1, included: 0 } }))).toContain('（第 1 次修改，委託單不含修改）')
    expect(proposalMessage(caseData, proposal({ version: 4 }))).not.toContain('次修改')
  })

  it('groups versions under the newest one', () => {
    const groups = newestVersions([proposal({ id: 1 }), proposal({ id: 3, groupId: 3 }), proposal({ id: 2, version: 2 })])
    expect(groups.map(({ latest, older }) => [latest.id, older.map(({ id }) => id)])).toEqual([[2, [1]], [3, []]])
  })
})
