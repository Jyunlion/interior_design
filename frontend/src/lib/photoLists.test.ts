import { describe, expect, it } from 'vitest'
import { missingPhotoItems, suggestedPhotoNames } from './photoLists.ts'

const lists = [
  { trade: '水電', names: ['給水管走向', '試壓表'] },
  { trade: '防水/泥作', names: ['防水層與轉角', '試壓表'] },
]

describe('photo lists', () => {
  it('suggests names for any trade of a combined entry, once each, and none for other trades', () => {
    expect(suggestedPhotoNames(lists, '水電工程')).toEqual(['給水管走向', '試壓表'])
    expect(suggestedPhotoNames(lists, '泥水師傅')).toEqual(['防水層與轉角', '試壓表'])
    expect(suggestedPhotoNames(lists, '水電、防水')).toEqual(['給水管走向', '試壓表', '防水層與轉角'])
    expect(suggestedPhotoNames(lists, '油漆')).toEqual([])
    expect(suggestedPhotoNames(lists, '')).toEqual([])
  })

  it('counts an item as missing only when it has no photo and is still wanted', () => {
    const items = [
      { id: 1, name: 'a', photoIds: [3], waived: false },
      { id: 2, name: 'b', photoIds: [], waived: true },
      { id: 3, name: 'c', photoIds: [], waived: false },
    ]
    expect(missingPhotoItems(items).map((item) => item.name)).toEqual(['c'])
  })
})
