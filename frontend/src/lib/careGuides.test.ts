import { describe, expect, it } from 'vitest'
import { careGuideDrafts, parseCareGuides } from './careGuides.ts'

describe('care guides', () => {
  it('turns guides into one tip per line and back, skipping blank rows and lines', () => {
    const drafts = careGuideDrafts([{ trade: '水電', tips: ['不要串接延長線', '跳電先拔電器'] }])
    expect(drafts).toEqual([{ trade: '水電', text: '不要串接延長線\n跳電先拔電器' }])
    expect(parseCareGuides([...drafts, { trade: ' ', text: '\n' }, { trade: ' 冷氣 ', text: ' 濾網每月洗 \n\n異音請報修' }])).toEqual({
      guides: [
        { trade: '水電', tips: ['不要串接延長線', '跳電先拔電器'] },
        { trade: '冷氣', tips: ['濾網每月洗', '異音請報修'] },
      ],
    })
  })

  it('rejects incomplete, long or duplicated guides', () => {
    expect(parseCareGuides([{ trade: '', text: '通風' }])).toEqual({ error: '保養須知請填工種' })
    expect(parseCareGuides([{ trade: '油漆', text: ' ' }])).toEqual({ error: '「油漆」至少寫一行保養須知' })
    expect(parseCareGuides([{ trade: '油漆', text: 'a\nb\nc\nd\ne\nf\ng\nh\ni' }])).toEqual({ error: '「油漆」的保養須知最多 8 行' })
    expect(parseCareGuides([{ trade: '油漆', text: '字'.repeat(81) }])).toEqual({ error: '「油漆」每一行請在 80 字以內' })
    expect(parseCareGuides([{ trade: '油漆', text: 'a' }, { trade: '油漆', text: 'b' }])).toEqual({ error: '保養須知的「油漆」重複了' })
  })
})
