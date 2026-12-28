import { describe, expect, it } from 'vitest'
import type { CashGapLeftOut, CashGapSuggestion } from '../api/cashGap.ts'
import type { BillingTriggerKind } from '../api/types.ts'
import { clientKnowsText, leftOutText, lowestText, missingLine, suggestionResult, suggestionText, undone } from './cashGap.ts'

const plain = (text: string) => text.replaceAll('\u00a0', ' ').replaceAll('\u2060', '')
const terms = (name: string, amount: number, percentMilli = 0, kind: BillingTriggerKind = '', trade = '') => ({ name, amount, percentMilli, kind, trade })
const low = (amount: number, before?: { number: number; name: string; on: string }) => ({ on: '2027-03-30', amount, before })

describe('lowestText', () => {
  const second = { number: 2, name: '水電完成', on: '2027-03-31' }
  it.each([
    ['names the installment that ends the gap', low(-570000, second), '2027-03-01', [], '3/30 最多要先墊 NT$ 570,000，在第 2 期「水電完成」進來之前。'],
    ['says now when the lowest day is today', low(-570000, second), '2027-03-30', [], '現在最多要先墊 NT$ 570,000，在第 2 期「水電完成」進來之前。'],
    ['says when nothing else is coming', low(-1000), '2027-03-01', [], '3/30 最多要先墊 NT$ 1,000，那時期款都收完了。'],
    ['remembers the retention', low(-1000), '2027-03-01', [{ reason: 'retention', names: ['保固金'], amount: 5000 }], '3/30 最多要先墊 NT$ 1,000，那時只剩保固金還沒收。'],
    ['says in one line that the money arrives first', low(20000, second), '2027-03-01', [], '業主的錢都比要付的先到，3/30 最低，還剩 NT$ 20,000。'],
  ] as const)('%s', (_, lowest, today, leftOut, text) => {
    expect(plain(lowestText({ lowest, today, leftOut: leftOut as unknown as CashGapLeftOut[] }))).toBe(text)
  })
})

describe('missingLine', () => {
  it('sends missing costs to the quote before signing and to the schedule after', () => {
    const missing: CashGapLeftOut = { reason: 'cost', names: ['木作', ''] }
    expect(missingLine(missing, 7, false).to).toBeUndefined()
    expect(missingLine(missing, 7, false).text).toContain('在報價的項目填成本')
    expect(missingLine(missing, 7, true).to).toBe('/cases/7?tab=schedule')
  })

  it('says how much has no pay day', () => {
    expect(plain(leftOutText({ reason: 'no_pay_day', names: ['油漆'], amount: 30000 }))).toBe('油漆 NT$ 30,000 不知道哪天付，沒算進圖裡，實際可能要墊更多。')
  })
})

describe('suggestions', () => {
  const earlier: CashGapSuggestion = {
    changes: [{ id: 2, number: 2, before: terms('水電完成', 300, 30000), after: terms('水電進場', 300, 30000, 'trade_start', '水電') }],
    lowest: low(-100),
  }
  const shifted: CashGapSuggestion = {
    changes: [
      { id: 1, number: 1, before: terms('簽約', 200, 20000), after: terms('簽約', 350, 35000) },
      { id: 3, number: 3, before: terms('木作完成', 400, 40000), after: terms('木作完成', 250, 25000) },
    ],
    lowest: low(0),
  }

  it('says what to change', () => {
    expect(suggestionText(earlier)).toBe('第 2 期「水電完成」改成水電進場就請款')
    expect(suggestionText(shifted)).toBe('第 1 期「簽約」20% → 35%，第 3 期「木作完成」40% → 25%')
  })

  it('says what is left to advance', () => {
    expect(plain(suggestionResult(low(-300), earlier))).toBe('最多先墊 NT$ 100，少墊 NT$ 200')
    expect(suggestionResult(low(-300), shifted)).toBe('這樣就不用先墊')
  })

  it('undoes by swapping both sides', () => {
    expect(undone(earlier)).toEqual([{ id: 2, before: earlier.changes[0].after, after: earlier.changes[0].before }])
  })
})

it('reminds the designer when the client already has the installments', () => {
  expect(clientKnowsText('draft')).toBe('')
  expect(clientKnowsText('sent')).toContain('跟著變')
  expect(clientKnowsText('confirmed')).toContain('先跟業主說好')
})
