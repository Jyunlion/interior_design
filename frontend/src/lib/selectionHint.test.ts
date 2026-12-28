import { describe, expect, it } from 'vitest'
import { submitHint } from './selectionHint.ts'

const tile = {}
const sofa = { furnishing: true }
const ownRug = { furnishing: true, clientBuys: true }

function hint(patch: Partial<Parameters<typeof submitHint>[0]>): string {
  return submitHint({ options: [tile], picked: [], answered: 0, rejected: 0, kept: 0, ...patch })
}

describe('submitHint', () => {
  it('promises that the crew follows the choice only for what the crew builds', () => {
    expect(hint({ options: [tile, sofa] })).toBe('確認後師傅會照這些品牌、型號、色號施作；家具軟裝由設計師照選好的款式訂購；之後要更換，設計師會另外新增一筆請您確認，可能需要追加費用。')
    expect(hint({ options: [tile, sofa], picked: [sofa], answered: 1 })).toBe('確認後家具軟裝由設計師照選好的款式訂購；之後要更換，設計師會另外新增一筆請您確認，可能需要追加費用。')
    expect(hint({ options: [ownRug] })).toBe('確認後您自己買的，請照選好的款式買；之後想換別款，請先跟設計師說，免得尺寸不合。')
  })

  it('says what happens when nothing is confirmed', () => {
    expect(hint({ answered: 1, kept: 1 })).toContain('照原本的做')
    expect(hint({ answered: 1, rejected: 1 })).toContain('找好新的選項再請您確認')
    expect(hint({ picked: [tile], answered: 2, rejected: 1 })).toContain('不喜歡的項目，設計師會再找新的給您。')
  })
})
