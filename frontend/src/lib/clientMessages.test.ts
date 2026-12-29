import { describe, expect, it } from 'vitest'
import { acceptanceMessage, changeOrderMessage, changeOrderSummary, quoteMessage, selectionMessage, selectionsMessage } from './clientMessages.ts'
import { toCaseClient } from './myWords.ts'
import { changeAmountText } from './format.ts'
import { progressMessage } from './progressStage.ts'

const wang = { name: '王宅', clientName: '王先生' }
const lin = { name: '林太太 中和浴室翻新', clientName: '林太太' }

describe('toCaseClient', () => {
  it('greets the client by name', () => {
    expect(toCaseClient(wang, '看這裡')).toBe('王先生您好，看這裡')
  })

  it('drops the name when the case name already carries it', () => {
    expect(toCaseClient(lin, '看這裡')).toBe('您好，看這裡')
    expect(toCaseClient({ name: '中和 林太太浴室', clientName: '林太太' }, '看這裡')).toBe('您好，看這裡')
  })

  it('falls back to a plain greeting without a client name', () => {
    expect(toCaseClient({ name: '王宅', clientName: '' }, '看這裡')).toBe('您好，看這裡')
    expect(toCaseClient({ name: '王宅', clientName: '  ' }, '看這裡')).toBe('您好，看這裡')
  })
})

describe('changeAmountText', () => {
  it('reads additions, reductions and no change in words', () => {
    expect(changeAmountText(12000)).toBe('追加 NT$ 12,000')
    expect(changeAmountText(-2000)).toBe('減少 NT$ 2,000')
    expect(changeAmountText(0)).toBe('金額不變')
  })
})

describe('quoteMessage', () => {
  it('names the client, case, version and total', () => {
    expect(quoteMessage(wang, { version: 2, total: 500000 })).toBe(
      '王先生您好，「王宅」第 2 版報價共 NT$ 500,000，請點連結看明細，確認無誤後按「我確認」：',
    )
  })

  it('does not repeat the client name already in the case name', () => {
    expect(quoteMessage(lin, { version: 1, total: 180000 })).toBe(
      '您好，「林太太 中和浴室翻新」第 1 版報價共 NT$ 180,000，請點連結看明細，確認無誤後按「我確認」：',
    )
  })

  it('says until when the quote is valid', () => {
    expect(quoteMessage(wang, { version: 1, total: 500000, validUntil: '2026-12-31' })).toBe(
      '王先生您好，「王宅」第 1 版報價共 NT$ 500,000，報價有效至 12/31（四），請點連結看明細，確認無誤後按「我確認」：',
    )
  })
})

describe('quoteMessage with business tax', () => {
  it('says the total includes the 5% business tax', () => {
    expect(quoteMessage(wang, { version: 1, total: 525000, tax: 25000 })).toBe(
      '王先生您好，「王宅」第 1 版報價共 NT$ 525,000（含 5% 營業稅 NT$ 25,000），請點連結看明細，確認無誤後按「我確認」：',
    )
  })
})

describe('quoteMessage with a design fee credit', () => {
  const credited = { version: 1, total: 976500, tax: 46500, designCredit: 50000, validUntil: '2026-12-31' }

  it('states one total and explains the credit on its own line', () => {
    expect(quoteMessage(wang, credited)).toBe(
      '王先生您好，「王宅」第 1 版報價總計 NT$ 976,500（含 5% 營業稅 NT$ 46,500），報價有效至 12/31（四）。\n這個總計已扣掉設計費折抵 NT$ 50,000，不用再另外扣。\n請點連結看明細，確認無誤後按「我確認」：',
    )
  })
})

describe('quoteMessage with a previous version', () => {
  const versionDiff = {
    previousVersion: 1,
    added: [{ trade: '', name: '系統櫃', unit: '式', quantityMilli: 1000, unitPrice: 15000, amount: 15000 }],
    removed: [],
    changed: [],
    discountBefore: 0,
    discountAfter: 0,
    totalBefore: 485000,
    totalAfter: 500000,
    totalDelta: 15000,
  }

  it('adds a line on what changed since the previous version', () => {
    expect(quoteMessage(wang, { version: 2, total: 500000, versionDiff })).toBe(
      '王先生您好，「王宅」第 2 版報價共 NT$ 500,000。\n這版比上一版多 NT$ 15,000，主要調整：新增 系統櫃。\n請點連結看明細，確認無誤後按「我確認」：',
    )
  })

  it('says which version it replaces and the total difference', () => {
    expect(quoteMessage(wang, { version: 2, total: 500000, versionDiff, replacesVersion: 1 })).toBe(
      '王先生您好，「王宅」第 2 版報價（取代第 1 版，請以這份為準）共 NT$ 500,000。\n這版比上一版多 NT$ 15,000，主要調整：新增 系統櫃。\n請點連結看明細，確認無誤後按「我確認」：',
    )
    const same = { ...versionDiff, added: [], totalBefore: 500000, totalDelta: 0 }
    const text = quoteMessage(wang, { version: 2, total: 500000, versionDiff: same, replacesVersion: 1, resentAt: '2026-12-22T03:00:00Z' })
    expect(text).toContain('第 2 版報價（取代第 1 版，12/22 更新，請以這份為準）')
    expect(text).toContain('這版總計和上一版相同。')
  })

  it('keeps the usual text when nothing changed', () => {
    const same = { ...versionDiff, added: [], totalBefore: 500000, totalDelta: 0 }
    expect(quoteMessage(wang, { version: 2, total: 500000, versionDiff: same })).toBe(
      '王先生您好，「王宅」第 2 版報價共 NT$ 500,000，請點連結看明細，確認無誤後按「我確認」：',
    )
  })
})

describe('changeOrderMessage', () => {
  it('says an addition and the reply deadline', () => {
    expect(changeOrderMessage(wang, { number: 3, title: '追加插座', total: 4500, replyBy: '2026-12-14' }, '2026-12-14')).toBe(
      '王先生您好，「王宅」變更單 #3「追加插座」追加 NT$ 4,500，請於 12/14（一）前點連結確認是否同意：',
    )
  })

  it('does not ask for an answer before a day that has passed', () => {
    expect(changeOrderMessage(wang, { number: 3, title: '追加插座', total: 4500, replyBy: '2026-12-14' }, '2026-12-15')).toContain('追加 NT$ 4,500，請儘快點連結確認是否同意：')
  })

  it('says a reduction instead of a negative amount', () => {
    expect(changeOrderMessage(lin, { number: 2, title: '取消層板', total: -2000, replyBy: '' })).toBe(
      '您好，「林太太 中和浴室翻新」變更單 #2「取消層板」減少 NT$ 2,000，請點連結確認是否同意：',
    )
  })

  it('tells the client how much they have overpaid after a reduction', () => {
    const billing = { merged: false, periods: [], overpaid: 109998 }
    expect(changeOrderMessage(lin, { number: 2, title: '取消系統櫃', total: -120000, replyBy: '', billing })).toBe(
      '您好，「林太太 中和浴室翻新」變更單 #2「取消系統櫃」減少 NT$ 120,000。您已多付 NT$ 109,998，同意後設計師會與您確認退款，請點連結確認是否同意：',
    )
  })
})

describe('quoteMessage for a resent quote', () => {
  it('says the same version was updated and when', () => {
    expect(quoteMessage(wang, { version: 1, total: 88000, resentAt: '2026-12-21T17:00:00Z' })).toBe(
      '王先生您好，「王宅」第 1 版報價（12/22 更新，請以這份為準）共 NT$ 88,000，請點連結看明細，確認無誤後按「我確認」：',
    )
  })
})

describe('link messages', () => {
  it('greet without repeating the client name', () => {
    expect(acceptanceMessage(lin)).toMatch(/^您好，「林太太 中和浴室翻新」驗收缺失/)
    expect(progressMessage(wang)).toBe('王先生您好，「王宅」施工進度與付款紀錄都在這裡：')
    expect(progressMessage(wang, true)).toBe('王先生您好，「王宅」目前進度和要您確認的項目都在這裡：')
    expect(selectionsMessage(lin)).toMatch(/^您好，「林太太 中和浴室翻新」這次討論的選材/)
  })
})

describe('selection messages', () => {
  const decide = (item: string, by: string) => ({ location: '客廳', item, by })

  it('say which day to decide by, unless it already passed', () => {
    expect(selectionMessage(lin, '客廳・地磚', 2, '2027-01-05', '2026-12-29')).toContain('有 2 款，麻煩在 1/5（二）前看過選一款')
    expect(selectionMessage(lin, '客廳・地磚', 2, '2026-12-01', '2026-12-29')).toContain('有 2 款，麻煩看過選一款')
    expect(selectionsMessage(lin, [decide('地磚', '2027-01-05')], '2026-12-29')).toContain('整理在這裡，請在 1/5（二）前選好，')
    expect(selectionsMessage(lin, [decide('窗簾', ''), decide('木地板', '2027-01-08'), decide('地磚', '2027-01-05')], '2026-12-29')).toContain('最早要決定的是「客廳 地磚」，請在 1/5（二）前選好，')
  })
})

describe('changeOrderSummary', () => {
  it('counts additions and deductions and states the net change', () => {
    const items = [{ quantityMilli: 1000 }, { quantityMilli: 2000 }, { quantityMilli: -4000 }]
    expect(changeOrderSummary(items, 4000)).toBe('本單追加 2 項、減項 1 項，合計追加 NT$ 4,000')
    expect(changeOrderSummary(items, -26000)).toBe('本單追加 2 項、減項 1 項，合計減少 NT$ 26,000')
  })

  it('leaves out an empty side', () => {
    expect(changeOrderSummary([{ quantityMilli: -4000 }], -26000)).toBe('本單減項 1 項，合計減少 NT$ 26,000')
    expect(changeOrderSummary([{ quantityMilli: 1000 }], 0)).toBe('本單追加 1 項，合計金額不變')
  })
})
