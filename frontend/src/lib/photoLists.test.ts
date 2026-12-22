import { describe, expect, it } from 'vitest'
import { missingPhotoItems, parsePhotoLists, photoListDrafts, suggestedPhotoNames } from './photoLists.ts'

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

  it('turns lists into one name per line and back, and rejects incomplete ones', () => {
    expect(photoListDrafts(lists)[0]).toEqual({ trade: '水電', text: '給水管走向\n試壓表' })
    expect(parsePhotoLists([{ trade: ' 水電 ', text: ' 試壓表 \n\n試壓表' }, { trade: '', text: '' }])).toEqual({ lists: [{ trade: '水電', names: ['試壓表'] }] })
    expect(parsePhotoLists([{ trade: '', text: '試壓表' }])).toEqual({ error: '拍照清單請填工種' })
    expect(parsePhotoLists([{ trade: '水電', text: '' }])).toEqual({ error: '「水電」至少寫一項要拍的；不用拍請刪除這個工種' })
    expect(parsePhotoLists([{ trade: '水電', text: '字'.repeat(31) }])).toEqual({ error: '「水電」每一項請在 30 字以內' })
    expect(parsePhotoLists([{ trade: '水電', text: Array.from({ length: 13 }, (_, i) => `第${i}項`).join('\n') }])).toEqual({ error: '「水電」最多 12 項' })
    expect(parsePhotoLists([{ trade: '水電', text: 'a' }, { trade: '水電', text: 'b' }])).toEqual({ error: '拍照清單的「水電」重複了' })
  })
})
