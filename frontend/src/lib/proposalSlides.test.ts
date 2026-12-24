import { describe, expect, it } from 'vitest'
import type { ProposalItem, ProposalOption, ProposalSection } from '../api/types.ts'
import { captionOf, sharedCaption } from './proposalCaptions.ts'
import { chapters, proposalSlides, slideTitle } from './proposalSlides.ts'

let lastId = 0

function item(title = '', spec = ''): ProposalItem {
  lastId += 1
  return { id: lastId, photoId: lastId, title, spec, reaction: '' }
}

function section(name: string, items: ProposalItem[], description = ''): ProposalSection {
  lastId += 1
  return { id: lastId, name, description, colors: [], items }
}

function option(name: string, ...sections: ProposalSection[]): ProposalOption {
  lastId += 1
  return { id: lastId, name, description: '', chosen: false, sections }
}

const proposal = {
  title: '設計提案',
  options: [option('方案 A', section('客廳', [item(), item()]), section('空的', []), section('主臥', [item()])), option('方案 B', section('客廳', [item()]), section('玄關', [], '留一面鏡子'))],
}

describe('proposalSlides', () => {
  it('goes from the cover through every space to shared spaces and the choice', () => {
    expect(proposalSlides(proposal).map((slide) => slideTitle(slide, proposal))).toEqual(['設計提案', '方案 A　客廳', '方案 A　客廳', '方案 A　主臥', '方案 B　客廳', '方案 B　玄關', '客廳比較', '選方案'])
  })

  it('lists each space once with the page it starts on', () => {
    expect(chapters(proposalSlides(proposal), proposal).map(({ label, at }) => [label, at])).toEqual([['封面', 0], ['方案 A　客廳', 1], ['方案 A　主臥', 3], ['方案 B　客廳', 4], ['方案 B　玄關', 5], ['客廳比較', 6], ['選方案', 7]])
  })

  it('has nothing to compare with a single scheme', () => {
    const single = { ...proposal, options: proposal.options.slice(0, 1) }
    expect(proposalSlides(single).map(({ kind }) => kind)).toEqual(['cover', 'space', 'space', 'space', 'choose'])
  })
})

describe('proposal captions', () => {
  it('writes a repeated caption once and drops generic ones', () => {
    const repeated = section('客廳', [item('參考圖'), item('參考圖')])
    expect(sharedCaption(repeated)).toBe('參考圖 2 張')
    expect(captionOf(repeated.items[0], repeated).title).toBe('')
    const mixed = section('客廳', [item('參考圖'), item('地磚', '霧面灰')])
    expect(sharedCaption(mixed)).toBe('')
    expect(mixed.items.map((photo) => captionOf(photo, mixed).title)).toEqual(['', '地磚'])
    const sameTile = section('浴室', [item('壁磚', '白'), item('壁磚', '灰')])
    expect(sameTile.items.map((photo) => captionOf(photo, sameTile).title)).toEqual(['壁磚', '壁磚'])
  })
})
