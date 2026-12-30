import { describe, expect, it } from 'vitest'
import type { Furnishing } from '../api/types.ts'
import { addStylePath, askClientMessage, furnishingTrade, hasAmounts, keyedRooms, namesToOffer, needsClientDates, overBudgetLines, placementBlocks, placementNote, placementSummary, priceParts, stateText, totalNotes, totals, totalText } from './furnishings.ts'

const plain = (text: string) => text.replaceAll('\u00a0', ' ')
const thing = (name: string, value: Partial<Furnishing> = {}): Furnishing => ({ space: '客廳', name, state: 'idea', clientBuys: false, spec: '', price: null, budget: 0, ...value })

describe('what blocks the placement day', () => {
  it('groups what is not ready, the most pressing first, and leaves out what is', () => {
    const items = [
      thing('沙發', { blocks: true }),
      thing('茶几', { state: 'ordered', expectedOn: '2027-01-20', late: true, blocks: true }),
      thing('立燈', { state: 'to_order', orderBy: '2027-01-08', blocks: true }),
      thing('單椅', { state: 'to_order', orderBy: '2027-01-04', blocks: true }),
      thing('地毯', { state: 'ordered', blocks: true }),
      thing('掛畫', { state: 'to_buy', clientBuys: true, blocks: true }),
      thing('邊几', { state: 'arrived' }),
    ]
    const groups = placementBlocks([{ name: '客廳', items }], '2027-01-05')
    expect(groups.map(({ title, detail, items: held }) => [title, detail, held.map(({ name }) => name)])).toEqual([
      ['會比擺場晚到', '', ['茶几']],
      ['還沒下訂', '該在 1/4 前訂', ['立燈', '單椅']],
      ['還沒找款式', '', ['沙發']],
      ['業主還沒買', '', ['掛畫']],
      ['沒寫哪天到', '', ['地毯']],
    ])
  })

  it('says until when the client has to decide, the first day in front', () => {
    const waiting = thing('沙發', { state: 'choosing', options: 2, decideBy: '2027-01-10', blocks: true })
    const passed = thing('單椅', { state: 'unasked', decideBy: '2027-01-02', overdue: true, blocks: true })
    expect(stateText(waiting)).toEqual({ text: '等業主選（2 款），1/10 前要決定', tone: 'wait' })
    expect(stateText(passed)).toEqual({ text: '還沒請業主選，1/2 就該決定了', tone: 'late' })
    expect(placementBlocks([{ name: '客廳', items: [waiting, passed] }], '2027-01-05').map(({ detail }) => detail)).toEqual(['1/2 就該決定了', '1/10 前要決定'])
  })

  it('takes what the client buys along to the form for its options', () => {
    expect(new URLSearchParams(addStylePath(7, { space: '主臥', name: '床架', clientBuys: true, itemId: 4 }).split('?')[1]).get('clientItem')).toBe('4')
    expect(addStylePath(7, { space: '主臥', name: '床架', clientBuys: false, itemId: 4 })).not.toContain('clientItem')
  })

  it('says it is all there only once everything has arrived', () => {
    const summary = (...items: Furnishing[]) => placementSummary([{ name: '客廳', items }]).text
    expect(summary(thing('沙發', { blocks: true }), thing('地毯', { state: 'arrived' }))).toBe('擺場前還卡 1 件')
    expect(summary(thing('沙發', { state: 'ordered', expectedOn: '2027-01-08' }), thing('地毯', { state: 'arrived' }))).toBe('沒有卡住的，1 件還在路上')
    expect(summary(thing('地毯', { state: 'arrived' }), thing('餐桌', { state: 'kept' }))).toBe('✓ 都到齊了，可以擺場')
  })

  it('counts the client items whose day is missing or too late', () => {
    const own = (value: Partial<Furnishing>) => thing('床架', { clientBuys: true, itemId: 1, on: '2027-01-15', state: 'to_buy', ...value })
    expect(needsClientDates([{ name: '主臥', items: [own({}), own({ neededBy: '2027-01-20', late: true }), own({ neededBy: '2027-01-10' }), own({ state: 'delivered' }), own({ on: '' })] }])).toBe(2)
  })

  it('says where the day comes from and warns when the crews finish later', () => {
    const base = { name: '家具進場', on: '2027-01-15' }
    expect(placementNote({ ...base, fixed: true })).toEqual({ text: '你訂的日期', warning: false })
    expect(placementNote({ ...base, fixed: true, estimateOn: '2027-01-20' }).warning).toBe(true)
    expect(placementNote({ ...base, on: '', waiting: ['油漆'] })).toEqual({ text: '油漆還沒排，排好就有日期', warning: true })
    expect(placementNote({ ...base, unconfirmed: true }).text).toBe('照排程估的，工班還沒確認')
  })
})

describe('what a furnishing costs', () => {
  const priceText = (item: Furnishing) => priceParts(item).join('・')

  it('names an extra for what the designer buys and an estimate for what the client buys', () => {
    expect(plain(priceText(thing('沙發', { price: { min: 30000, max: 48000 }, budget: 40000 })))).toBe('加 NT$ 30,000～48,000・預算 NT$ 40,000')
    expect(plain(priceText(thing('沙發', { price: { min: 48000, max: 48000 }, clientBuys: true })))).toBe('約 NT$ 48,000')
    expect(priceText(thing('沙發'))).toBe('還沒寫價錢')
    expect(priceText(thing('沙發', { price: { min: 0, max: 0 } }))).toBe('已含在報價')
  })

  it('names every option over the budget, not only when the cheapest one is', () => {
    const lines = (item: Furnishing) => overBudgetLines(item).map(plain)
    expect(lines(thing('沙發', { options: 2, overBudget: [{ spec: 'L 型 260 cm', by: 12000 }] }))).toEqual(['「L 型 260 cm」比預算多 NT$ 12,000'])
    expect(lines(thing('沙發', { options: 2, overBudget: [{ spec: '義大利進口半牛皮三人座含腳椅', by: 1 }, { spec: '義大利進口半牛皮三人座含腳椅與抱枕', by: 2 }] }))).toEqual(['「義大利進口半牛皮三人座含腳椅」比預算多 NT$ 1', '「義大利進口半牛皮三人座含腳椅…」比預算多 NT$ 2'])
    expect(lines(thing('沙發', { overBudget: [{ spec: '三人座', by: 8000 }] }))).toEqual(['比預算多 NT$ 8,000'])
    expect(lines(thing('沙發'))).toEqual([])
  })

  it('counts nothing for what the client turned down and says how many things are still open', () => {
    const turnedDown = thing('沙發', { state: 'again', price: { min: 48000, max: 48000 }, budget: 40000 })
    const { studio, client } = totals([{ name: '客廳', items: [turnedDown, thing('地毯', { state: 'to_order', price: { min: 5000, max: 5000 } }), thing('單椅', { state: 'choosing', price: { min: 6000, max: 9000 } }), { ...turnedDown, name: '掛畫', clientBuys: true }] }])
    expect(plain(totalText(studio!, false))).toBe('加 NT$ 11,000～14,000')
    expect(totalNotes(studio!)).toEqual(['2 項還沒定，業主不要的 1 項沒算'])
    expect(totalText(client!, true)).toBe('還沒有金額')
    expect(totalText(totals([{ name: '客廳', items: [turnedDown] }]).studio!, false)).toBe('還沒有金額')
    expect(priceParts(turnedDown).map(plain)).toEqual(['還沒定，不算進合計', '預算 NT$ 40,000'])
  })

  it('adds the two buyers apart, takes a budget until there is a price and leaves out what is kept', () => {
    const items = [
      thing('沙發', { price: { min: 30000, max: 48000 } }),
      thing('地毯', { budget: 5000 }),
      thing('窗簾', { price: { min: 0, max: 0 } }),
      thing('掛畫'),
      thing('床架', { clientBuys: true, price: { min: 20000, max: 20000 } }),
      thing('舊餐桌', { clientBuys: true, state: 'kept', budget: 9000 }),
    ]
    const { studio, client } = totals([{ name: '客廳', items }])
    expect(plain(totalText(studio!, false))).toBe('加 NT$ 35,000～53,000')
    expect(totalNotes(studio!)).toEqual(['1 項已含在報價、1 項沒寫金額', '4 項還沒定'])
    expect(plain(totalText(client!, true))).toBe('約 NT$ 20,000')
    expect(totals([])).toEqual({ studio: null, client: null })
    expect([[], [thing('掛畫'), thing('床架', { clientBuys: true })], [thing('掛畫'), thing('床架', { clientBuys: true, budget: 9000 })]].map((listed) => hasAmounts(totals([{ name: '客廳', items: listed }])))).toEqual([false, false, true])
    expect(totalText(totals([{ name: '客廳', items: [thing('掛畫')] }]).studio!, false)).toBe('還沒有金額')
    expect(totalText(totals([{ name: '客廳', items: [thing('窗簾', { price: { min: 0, max: 0 } })] }]).studio!, false)).toBe('不加價')
  })
})

describe('listing furnishings', () => {
  it('offers planned lamps first and never what the room already has', () => {
    const offered = namesToOffer('客廳', { rooms: [{ name: '客廳', items: [thing('沙發')] }], lamps: [{ space: '客廳', name: '主燈', quantity: 1 }, { space: '主臥', name: '床邊吊燈', quantity: 2 }] })
    expect(offered[0]).toBe('主燈')
    expect(offered).toContain('地毯')
    expect(offered).not.toContain('沙發')
    expect(offered).not.toContain('床邊吊燈')
  })

  it('keeps two things with one name in a room apart', () => {
    expect(keyedRooms([{ name: '客廳', items: [thing('單椅'), thing('單椅')] }])[0].items.map(({ key }) => key)).toEqual(['客廳/單椅', '客廳/單椅/1'])
  })

  it('opens a new selection with the room, name and trade filled in', () => {
    expect(['布簾', '餐桌吊燈', '沙發'].map(furnishingTrade)).toEqual(['窗簾', '', '軟裝'])
    expect(new URLSearchParams(addStylePath(7, thing('沙發')).split('?')[1]).toString()).toBe(new URLSearchParams({ tab: 'selections', add: '客廳', item: '沙發', trade: '軟裝' }).toString())
  })

  it('says the state in words and marks what is late', () => {
    expect(stateText(thing('沙發', { state: 'choosing', options: 3 }))).toEqual({ text: '等業主選（3 款）', tone: 'wait' })
    expect(stateText(thing('沙發', { state: 'ordered', expectedOn: '2027-01-20', late: true }))).toEqual({ text: '已下訂，1/20 到', tone: 'late' })
    expect(stateText(thing('床架', { state: 'to_buy', neededBy: '2027-01-15' })).text).toBe('業主還沒買，1/15 前要到')
  })
})

describe('asking the client to choose', () => {
  const today = '2027-01-05'
  const message = (...items: Furnishing[]) => askClientMessage({ caseName: '林宅', clientName: '林小姐', rooms: [{ name: '客廳', items }] }, today)

  it('says until when to decide, how many options there are and what the client buys', () => {
    const text = message(
      thing('單椅', { state: 'choosing', decideBy: '2027-01-15' }),
      thing('沙發', { state: 'unasked', options: 2, decideBy: '2027-01-08', budget: 40000 }),
      thing('立燈', { state: 'unasked', decideBy: '2027-01-08', clientBuys: true }),
      thing('掛畫', { state: 'unasked' }),
      thing('地毯', { state: 'again' }),
      thing('床墊', { space: '主臥', state: 'to_buy', clientBuys: true, neededBy: '2027-01-20' }),
      thing('床架', { space: '主臥', state: 'bought', clientBuys: true }),
    )
    expect(text).toBe(
      [
        '林小姐您好，「林宅」的軟裝要請您選款式：',
        '1/8（五）前決定：客廳 沙發（2 款選一款）、客廳 立燈',
        '1/15（五）前決定：客廳 單椅',
        '這幾樣也麻煩您選：客廳 掛畫',
        '您自己買的：客廳 立燈、主臥 床墊（1/20（三）前要到）',
        '麻煩在連結上看過、選好後直接確認：',
      ].join('\n'),
    )
  })

  it('asks at once for what should have been decided and stays quiet about buying when the client buys nothing', () => {
    const text = message(thing('沙發', { state: 'unasked', decideBy: '2027-01-02' }), thing('單椅', { state: 'choosing', decideBy: '2027-01-04' }))
    expect(text).toContain('這幾樣已經要決定了，麻煩先選：客廳 沙發、客廳 單椅')
    expect(text).not.toContain('自己買')
  })
})
