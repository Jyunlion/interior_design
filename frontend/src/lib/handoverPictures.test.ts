import { describe, expect, it } from 'vitest'
import { commonHandoverItems } from './handover.ts'
import { handoverShape } from './handoverPictures.ts'

describe('handoverShape', () => {
  it('gives every common item its own picture and anything else a neutral box', () => {
    expect(commonHandoverItems.map(handoverShape)).toEqual(['key', 'key', 'remote', 'warranty', 'booklet', 'spare'])
    expect(['社區感應扣', '磁扣', '冷氣遙控器', '備用壁磚', '剩餘木地板', '室內鎖匙', '花瓶'].map(handoverShape)).toEqual(['card', 'card', 'remote', 'tile', 'floor', 'key', 'other'])
  })
})
