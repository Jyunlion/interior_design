import { describe, expect, it } from 'vitest'
import type { QuoteUsualItems, UsualItem } from '../api/types.ts'
import { blankItem, type DraftItem } from './items.ts'
import { compactName, forgottenItems, habitText, missingItems, missingTitle, quotedWork, relevantLessons, splitDetails, splitUnneeded } from './missingItems.ts'

const none: QuoteUsualItems = { quotes: 0, sameHouseType: false, trades: [], items: [], unneeded: [] }

function line(trade: string, name: string, more: Partial<DraftItem> = {}): DraftItem {
  return { ...blankItem(trade), name, unitPrice: '100', ...more }
}

function usualItem(trade: string, name: string, quotes = 7, lastUnitPrice = 300): UsualItem {
  return { key: compactName(name), trade, name, unit: '坪', quotes, lastUnitPrice }
}

const cleaning = usualItem('清潔', '細清')
const wiring = usualItem('水電', '全室配線', 8, 90000)
const outlets = usualItem('水電工程', '插座新增', 6, 900)
const usual: QuoteUsualItems = {
  ...none,
  quotes: 8,
  trades: [
    { key: '水電', trade: '水電', quotes: 8, top: wiring },
    { key: '清潔', trade: '清潔', quotes: 7, top: cleaning },
  ],
  items: [wiring, cleaning, outlets],
}

function titles(quoteItems: DraftItem[], from = usual): string[] {
  return missingItems(from, quotedWork(quoteItems)).map((item) => item.title)
}

describe('missing items of a long quote', () => {
  it('reads each usual item a fixed number of times, however many lines the quote has', () => {
    const readsFor = (length: number) => {
      let reads = 0
      const counted = {
        ...outlets,
        get trade() {
          reads++
          return '水電工程'
        },
      }
      missingItems({ ...usual, items: [counted] }, Array.from({ length }, (_, index) => line('油漆', `批土 ${index}`)))
      return reads
    }
    expect(readsFor(200)).toBe(readsFor(2))
  })
})

describe('missing items by habit', () => {
  it('names a missing trade once, and its items only after the trade is quoted', () => {
    expect(titles([line('油漆', '乳膠漆')])).toEqual(['水電', '清潔'])
    expect(titles([line('水電師傅', '全室配線')])).toEqual(['清潔', '插座新增'])
  })

  it('finds the work under another trade, a longer name or a note', () => {
    expect(titles([line('水電', '配線'), line('其他', '全室細清及玻璃')])).toEqual(['全室配線', '插座新增'])
    expect(titles([line('水電', '全室配線（含 插座 新增）'), line('', '交屋打掃', { note: '含細清' })])).toEqual([])
    expect(titles([line('水電', '插座新增、配線'), line('雜項', '清潔費')])).toEqual(['全室配線'])
  })

  it('takes one line for the whole trade as covering its items', () => {
    expect(titles([line('水電', '水電工程'), line('', '清潔費用')])).toEqual([])
  })

  it('ignores deductions and waits for the first named item', () => {
    expect(titles([blankItem()])).toEqual([])
    expect(titles([line('水電', '全室配線、插座新增'), line('清潔', '細清', { deduction: true })])).toEqual(['清潔'])
  })

  it('tells how often and the last price', () => {
    const [electric, clean] = missingItems(usual, [line('油漆', '乳膠漆')])
    expect(habitText(electric, 8)).toBe('每次都有・上次 NT$ 90,000／坪')
    expect(habitText(clean, 8)).toBe('過去 8 份有 7 份・上次 NT$ 300／坪')
    expect(clean).toMatchObject({ keys: ['trade:清潔'], name: '細清', unitPrice: 300, reason: '整個工種都沒有，常報「細清」' })
  })

  it('never counts higher after a trade is added, and groups what that trade usually includes', () => {
    const before = splitDetails(missingItems(usual, [line('油漆', '乳膠漆')]))
    const after = splitDetails(missingItems(usual, [line('油漆', '乳膠漆'), line('水電師傅', '全室配線')]))
    expect(missingTitle(before)).toBe('可能漏了 2 項')
    expect(missingTitle(after)).toBe('可能漏了 1 項')
    expect(after.details.map(({ trade, items }) => [trade, items.map((item) => item.title)])).toEqual([['水電工程', ['插座新增']]])
    expect(missingTitle(splitDetails(missingItems(usual, [line('水電', '全室配線'), line('清潔', '細清')])))).toBe('常報的工種都有了，還有細項可以看')
    expect(missingTitle(splitDetails([]))).toBe('常報的項目都看過了')
  })

  it('keeps what this case does not need apart', () => {
    const { needed, skipped } = splitUnneeded(missingItems(usual, [line('油漆', '乳膠漆')]), ['trade:清潔'])
    expect(needed.map((item) => item.title)).toEqual(['水電'])
    expect(skipped.map((item) => item.title)).toEqual(['清潔'])
  })
})

describe('missing items by what the quote says', () => {
  it.each([
    ['demolition without hauling', [line('拆除', '舊櫥櫃')], ['廢棄物清運']],
    ['walls taken down without repair', [line('木工', '隔間牆拆除', { note: '含清運' })], ['拆除後牆地面修補']],
    ['bathroom tiles without waterproofing', [line('泥作', '地壁磁磚', { space: '主浴' })], ['浴室防水']],
    ['a wooden ceiling without paint', [line('木作', '平釘天花板')], ['天花板批土刷漆']],
  ])('%s', (_, items, expected) => {
    expect(titles(items, none)).toEqual(expected)
    expect(missingItems(none, items)[0]).toMatchObject({ unitPrice: 0, quotes: 0 })
    expect(habitText(missingItems(none, items)[0], 0)).toBe('單價要自己填')
  })

  it.each([
    ['hauling written in a note', [line('拆除', '舊櫥櫃', { note: '含廢棄物載運' })]],
    ['repair after demolition is not demolition', [line('泥作', '拆除後修補')]],
    ['tiles outside wet rooms', [line('泥作', '客廳地坪磁磚')]],
    ['removed bathroom tiles', [line('拆除', '浴室壁面磁磚打除', { note: '含清運' }), line('泥作', '粉光')]],
    ['a ceiling that needs no paint', [line('木作', 'PVC天花板')]],
    ['wallpapered ceiling', [line('木作', '平釘天花板'), line('壁紙', '天花板')]],
  ])('stays quiet for %s', (_, items) => {
    expect(titles(items, none)).toEqual([])
  })

  it('joins the same work known from past quotes and remembers both', () => {
    const hauling = usualItem('清運', '垃圾清運', 8, 6000)
    const past = { ...usual, trades: [{ key: '清運', trade: '清運', quotes: 6, top: hauling }], items: [hauling] }
    const missing = missingItems(past, [line('拆除', '舊櫥櫃')])
    expect(missing).toHaveLength(1)
    expect(missing[0]).toMatchObject({ keys: ['rule:waste', 'item:垃圾清運', 'trade:清運'], name: '垃圾清運', unitPrice: 6000, reason: '有拆除，沒有清運', quotes: 8 })
    expect(splitUnneeded(missing, ['trade:清運']).needed).toEqual([])
  })
})

describe('items the trial just left out', () => {
  const work = quotedWork([line('水電', '全室配線'), line('水電', '插座新增'), line('泥作', '浴室地磚')])
  const forgotten = (...leftOut: DraftItem[]) => forgottenItems(usual, work, quotedWork(leftOut)).map(({ title }) => title)

  it('are not called forgotten, while the rest still is', () => {
    expect(forgotten()).toEqual(['浴室防水', '清潔'])
    expect(forgotten(line('清潔', '細清'))).toEqual(['浴室防水'])
    expect(forgotten(line('清潔', '細清'), line('防水', '浴室防水'))).toEqual([])
  })

  it('bring no reminders of their own', () => {
    expect(forgotten(line('木作', '客廳天花板'))).toEqual(['浴室防水', '清潔'])
  })
})

describe('以前報少的工種', () => {
  const taught: QuoteUsualItems = { ...none, lessons: [{ key: '泥作', trade: '泥作', cases: 2, percent: 12 }, { key: '油漆', trade: '油漆', cases: 3, percent: 8 }] }

  it('報價用到那個工種才提醒，按過知道了就不再出現', () => {
    const items = [line('泥作工程', '浴室貼磚'), line('油漆', '折讓', { deduction: true })]
    expect(relevantLessons(taught, quotedWork(items))).toEqual([{ keys: ['lesson:泥作'], trade: '泥作', text: '最近 2 案實際比報的多花約 12%' }])
    expect(relevantLessons({ ...taught, unneeded: ['lesson:泥作'] }, quotedWork(items))).toEqual([])
    expect(relevantLessons(null, quotedWork(items))).toEqual([])
  })

  it('和漏項寫在同一行', () => {
    const lessons = relevantLessons(taught, [line('泥作', '貼磚')])
    const missing = missingItems(usual, [line('水電', '全室配線')])
    expect(missingTitle({ main: [], details: [] }, lessons)).toBe('泥作以前報少了')
    expect(missingTitle(splitDetails(missing), lessons)).toBe('可能漏了 1 項，泥作以前報少了')
  })
})
