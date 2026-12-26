import { describe, expect, it } from 'vitest'
import type { BorrowedSample } from '../api/types.ts'
import { extendMessage, groupBorrowed, returnMessage, returnState, returnText, vendorChoices } from './borrowedSamples.ts'

const today = '2026-12-10'

function sample(id: number, vendor: string, returnOn: string, name = ''): BorrowedSample {
  return { id, vendor, returnOn, name, photoId: id, borrowedOn: '2026-12-01', caseId: 3, caseName: '林宅', selectionId: 0, selectionName: '', materialId: 0, materialName: '', returnedAt: null }
}

describe('借來的樣品', () => {
  it('最早要還的廠商在最前面，同一家放一起', () => {
    const groups = groupBorrowed([sample(1, '森木', '2026-12-20'), sample(2, '冠軍建材', '2026-12-24'), sample(3, '冠軍建材', '2026-12-08')])
    expect(groups.map(({ vendor, returnOn, samples }) => [vendor, returnOn, samples.map(({ id }) => id)])).toEqual([
      ['冠軍建材', '2026-12-08', [3, 2]],
      ['森木', '2026-12-20', [1]],
    ])
  })

  it.each([
    ['2026-12-08', 'late', '過了 2 天還沒還'],
    ['2026-12-10', 'soon', '今天要還'],
    ['2026-12-11', 'soon', '明天要還'],
    ['2026-12-12', 'soon', '12/12（六）要還'],
    ['2026-12-13', 'later', '12/13（日）要還'],
  ])('%s 是 %s：%s', (day, state, text) => {
    expect([returnState(day, today), returnText(day, today)]).toEqual([state, text])
  })

  it('傳給廠商的訊息寫哪天借的、有哪幾件，不寫案名', () => {
    const borrowed = [sample(1, '冠軍建材', today, '灰色霧面'), sample(2, '冠軍建材', today)]
    expect(returnMessage('冠軍建材', borrowed)).toBe('冠軍建材您好，12/1（二）跟您借的 2 件樣品用完了，想約時間歸還：\n・灰色霧面\n・其他 1 件\n請問哪天方便拿過去，或是您會派人來收？謝謝！')
    expect(returnMessage('冠軍建材', [borrowed[1]])).toContain('想約時間歸還。\n請問')
    expect(extendMessage('冠軍建材', borrowed, '2026-12-24')).toContain('想延到 12/24（四）再還')
    expect(extendMessage('冠軍建材', borrowed, '2026-12-24')).not.toContain('林宅')
  })

  it('打字找到借過、買過與通訊錄裡的廠商，選好的仍列出常用的', () => {
    const vendors = ['冠軍建材', '森木', 'KD木皮']
    expect(vendorChoices(vendors, '', 2)).toEqual(['冠軍建材', '森木'])
    expect(vendorChoices(vendors, 'kd', 2)).toEqual(['KD木皮'])
    expect(vendorChoices(vendors, 'KD木皮', 2)).toEqual(['冠軍建材', '森木', 'KD木皮'])
    expect(vendorChoices(vendors, '新的廠商')).toEqual([])
  })
})
