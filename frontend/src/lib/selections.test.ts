import { describe, expect, it } from 'vitest'
import type { Selection } from '../api/types.ts'
import { draftGroups, optionLabels } from './selections.ts'

function selection(id: number, location: string, item: string, status: Selection['status'] = 'draft'): Selection {
  return { id, caseId: 1, location, item, spec: `規格${id}`, note: '', trade: '', photoIds: [], status, confirmedAt: null, confirmedBy: '', createdAt: '' }
}

describe('selection options', () => {
  it('groups drafts with the same location and item as options', () => {
    const list = [selection(1, '主臥', '地板'), selection(2, '浴室', '壁磚'), selection(3, '主臥', '地板'), selection(4, '主臥', '地板', 'confirmed')]
    expect(draftGroups(list).map((g) => [g.title, g.options.map((o) => o.id)])).toEqual([
      ['主臥・地板', [1, 3]],
      ['浴室・壁磚', [2]],
    ])
    expect([...optionLabels(list)]).toEqual([
      [1, '選項 A'],
      [3, '選項 B'],
    ])
  })
})
