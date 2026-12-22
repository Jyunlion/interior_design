import { describe, expect, it } from 'vitest'
import type { PairablePhoto } from '../api/types.ts'
import { groupPairablePhotos, movedIds } from './beforeAfter.ts'

const photo = (id: number, source: PairablePhoto['source'], takenOn: string): PairablePhoto => ({ id, source, label: '', takenOn })

describe('before-after helpers', () => {
  it('groups photos by source, then by day in date order', () => {
    const groups = groupPairablePhotos([
      photo(1, 'punch_item', '2026-12-10'),
      photo(2, 'site_log', '2026-11-02'),
      photo(3, 'site_log', '2026-11-01'),
      photo(4, 'site_log', '2026-11-02'),
    ])
    expect(groups.map((group) => group.label)).toEqual(['施工日誌', '驗收缺失'])
    expect(groups[0].days.map((day) => [day.day, day.photos.map((p) => p.id)])).toEqual([
      ['2026-11-01', [3]],
      ['2026-11-02', [2, 4]],
    ])
  })

  it('moves an id one step and stops at the ends', () => {
    expect(movedIds([1, 2, 3], 2, -1)).toEqual([2, 1, 3])
    expect(movedIds([1, 2, 3], 3, 1)).toEqual([1, 2, 3])
    expect(movedIds([1, 2, 3], 1, -1)).toEqual([1, 2, 3])
  })
})
