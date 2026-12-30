import { describe, expect, it } from 'vitest'
import { makeLookback, makeLookbackTrade } from '../test/caseLookback.ts'
import { finishedMargin } from './expenses.ts'
import { gapParts, gapPercent, gapResult, lookbackGaps, lookbackStory, overQuoteTrades, quoteLineAt, refusalText, teachingTrades, tradeBar, tradeVerdict } from './caseLookback.ts'

const plain = (texts: string[]) => texts.map((text) => text.replaceAll('\u00a0', ' '))

const tiling = makeLookbackTrade({ trade: '泥作', state: 'over', quotedCost: 300000, spent: 336000, gap: 36000 })
const wood = makeLookbackTrade({ trade: '木作', state: 'under', quotedCost: 200000, spent: 190000, gap: -10000 })

describe('一句話說這案賺多少', () => {
  it('賺得比預估少時，說少多少和差最多的工種', () => {
    const story = lookbackStory(makeLookback({ trades: [tiling, wood], gap: 26000 }))
    expect(plain(story.clauses)).toEqual(['最後賺 NT$ 174,000', '比報價時預估少 NT$ 26,000', '差最多的是泥作'])
    expect(story.note).toBe('實際毛利 24.9%，報價毛利 28.6%（未稅）')
  })

  it('整體有省，還是提醒多花的工種', () => {
    const saved = { ...wood, spent: 150000, gap: -50000 }
    expect(plain(lookbackStory(makeLookback({ trades: [tiling, saved], quotedCost: 540000, gap: -14000 })).clauses)).toEqual(['最後賺 NT$ 174,000', '比報價時預估多 NT$ 14,000', '不過泥作多花了 NT$ 36,000'])
  })

  it('有工種沒記支出時標暫時，和支出頁算一樣的數字', () => {
    const painting = makeLookbackTrade({ trade: '油漆', state: 'unrecorded', quotedCost: 80000, spent: 0, gap: -80000 })
    const recorded = makeLookback({ trades: [tiling, wood, painting], gap: -54000, unrecordedCost: 80000 })
    const lookback = { ...recorded, report: recorded.report && { ...recorded.report, finishedCost: 606000, unrecordedTrades: ['油漆'] } }
    const onExpensesPage = finishedMargin(700000, { ...lookback.report, expenseTotal: lookback.spent })
    expect(onExpensesPage).toMatchObject({ complete: false, margin: { amount: 94000 } })
    const story = lookbackStory(lookback)
    expect(plain(story.clauses)).toEqual(['暫時約賺 NT$ 94,000', '比報價時預估少 NT$ 106,000', '差最多的是泥作'])
    expect(story.note).toBe('支出還沒記齊')
    expect(plain(lookbackGaps(lookback))).toEqual(['油漆有報價但沒記支出，先照報價成本算。'])
  })

  it('談好的錢或材料費還沒記成支出時，也是暫時', () => {
    const lookback = makeLookback({ trades: [tiling], gap: 36000 })
    const report = { ...lookback.report!, finishedCost: 546000 }
    expect(plain(lookbackStory({ ...lookback, report }).clauses)[0]).toBe('暫時約賺 NT$ 154,000')
    expect(plain(lookbackStory({ ...lookback, report: { ...lookback.report!, atMost: true } }).clauses)[0]).toBe('暫時約賺 NT$ 174,000')
    expect(plain(lookbackStory({ ...lookback, report: { ...report, revenue: 500000 } }).clauses)[0]).toBe('暫時約虧 NT$ 46,000')
  })

  it('記的不到一半時，不說比預估多賺', () => {
    const thin = makeLookback({ trades: [{ ...wood, state: 'incomplete', spent: 80000, gap: -120000 }], quotedCost: 600000, gap: -74000, unrecordedCost: 120000 })
    expect(plain(lookbackStory(thin).clauses)).toEqual(['暫時約賺 NT$ 174,000', '和報價時預估的比，還看不出來'])
  })

  it('支出太少就不下結論', () => {
    const story = lookbackStory(makeLookback({ reading: 'few', quotedCost: 500000, spent: 60000, trades: [{ ...wood, state: 'unrecorded', spent: 0 }] }))
    expect(story.clauses).toEqual(['記的支出太少，看不準'])
    expect(plain([story.note])).toEqual(['報價估的成本是 NT$ 500,000，目前只記了 NT$ 60,000。木作還沒有支出。'])
    expect(lookbackStory(makeLookback({ reading: 'nothing' })).clauses).toEqual(['還沒記支出', '看不出這案賺多少'])
  })

  it('有項目沒填成本時不說差多少', () => {
    const lookback = makeLookback({ trades: [tiling], missingCost: 2, gap: 36000 })
    expect(plain(lookbackStory(lookback).clauses)).toEqual(['最後賺 NT$ 174,000', '差最多的是泥作'])
    expect(lookbackGaps(lookback)).toEqual(['報價有 2 項沒填成本，沒辦法算整案差多少。'])
  })

  it('虧錢就說虧', () => {
    const lookback = makeLookback()
    expect(plain(lookbackStory({ ...lookback, report: lookback.report && { ...lookback.report, revenue: 521000, profit: -5000 } }).clauses)[0]).toBe('最後虧 NT$ 5,000')
  })
})

describe('報的和花的對照條', () => {
  it('超過的面積和多花的錢成比例', () => {
    const small = makeLookbackTrade({ trade: '清潔', state: 'over', quotedCost: 150000, spent: 186000, gap: 36000 })
    const [big, thin] = [tiling, small].map((trade) => tradeBar(trade, [tiling, small]))
    expect(big.within).toBe(quoteLineAt)
    expect(big.over * big.height).toBeCloseTo(thin.over * thin.height)
  })

  it('沒報到的從報價線開始畫，超出畫面的切斷', () => {
    const glass = makeLookbackTrade({ trade: '玻璃', state: 'unquoted', quotedCost: 0, spent: 7000, gap: 7000 })
    expect(tradeBar(glass, [tiling, glass])).toMatchObject({ within: 0, short: 0, cut: false })
    expect(tradeBar({ ...tiling, spent: 900000 }, [tiling])).toMatchObject({ over: 40, cut: true })
    expect(tradeBar(wood, [tiling, wood])).toMatchObject({ over: 0, short: 3 })
  })
})

it('沒填成本但花的比售價多，還是標出來', () => {
  const uncosted = makeLookbackTrade({ state: 'uncosted', missingCost: 1, quotedPrice: 50000, spent: 60000 })
  expect(tradeVerdict(uncosted)).toEqual({ text: '花的比售價多', tone: 'over' })
  expect(tradeVerdict({ ...uncosted, spent: 40000 }).text).toBe('沒填成本')
})

it('支出記得太少時，不說省了多少', () => {
  expect(tradeVerdict(wood, false).text).toBe('還看不準')
  expect(tradeVerdict({ ...wood, state: 'incomplete' }).text).toBe('還看不準')
  expect(lookbackGaps(makeLookback({ trades: [{ ...wood, state: 'incomplete' }] }))).toEqual(['木作記的支出不到報價成本的一半，可能還沒記完。'])
})

it('只有超支而且看得準時才談下次怎麼報', () => {
  const lookback = makeLookback({ trades: [{ ...tiling, refusal: 'no_items' }, { ...wood, refusal: 'not_over' }] })
  expect(teachingTrades(lookback).map(({ trade }) => trade)).toEqual(['泥作'])
  expect(teachingTrades({ ...lookback, reading: 'few' })).toEqual([])
  expect(refusalText({ ...tiling, refusal: 'no_items' })).toBe('這案的項目都用「式」報，沒有單價可以跟著改。下次整筆多抓 12%。')
  expect(gapPercent({ ...tiling, quotedCost: 164500, spent: 195000, gap: 30500 })).toBe(18.5)
})

it('合計把多花、省下和沒記齊的分開，加起來就是整案的差', () => {
  const lookback = makeLookback({ gap: -997500, absorbed: 59600, recovered: 31500, unrecordedCost: 1057100, trades: [{ ...tiling, recovered: 31500 }, { ...wood, state: 'incomplete' }] })
  expect(gapParts(lookback)).toEqual([{ label: '多花的工種', amount: 59600 }, { label: '支出還沒記齊的工種', amount: -1057100 }])
  expect(gapParts(lookback).reduce((sum, { amount }) => sum + amount, 0)).toBe(lookback.gap)
  expect(plain([gapResult(lookback)])).toEqual(['帳上少 NT$ 997,500，還不能算省下'])
  expect(overQuoteTrades(lookback)).toBe(1)
  expect(gapParts(makeLookback({ gap: 36000, absorbed: 36000 }))).toEqual([])
  expect(plain([gapResult({ gap: -10000, unrecordedCost: 0 }), gapResult({ gap: 500, unrecordedCost: 9 })])).toEqual(['少花 NT$ 10,000', '至少多花 NT$ 500'])
})
