import type { CaseLookback, LookbackTrade } from '../api/caseLookback.ts'
import { tradeName } from './caseProfit.ts'
import { expectedMargin, finishedMargin, quotedMarginName } from './expenses.ts'
import { unbrokenMoney } from './format.ts'
import type { Margin } from './profitDrop.ts'

const unfinishedNote = '支出還沒記齊'

export type Story = { clauses: string[]; note: string }

const joined = (trades: LookbackTrade[]) => trades.map(({ trade }) => tradeName(trade)).join('、')

const inState = (lookback: CaseLookback, ...states: LookbackTrade['state'][]) => lookback.trades.filter(({ state }) => states.includes(state))

type LookbackMargin = { provisional: boolean; margin: Margin; less: number }

function lookbackMargin({ report, quotedCost, spent, unrecordedCost }: CaseLookback): LookbackMargin {
  const revenue = report?.revenue ?? 0
  const { complete, margin } = finishedMargin(revenue, { ...report, expenseTotal: spent })
  return { provisional: !complete || unrecordedCost > 0, margin, less: revenue - quotedCost - margin.amount }
}

function resultText({ provisional, margin }: LookbackMargin): string {
  return `${provisional ? '暫時約' : '最後'}${margin.amount < 0 ? '虧' : '賺'} ${unbrokenMoney(Math.abs(margin.amount))}`
}

function comparedText({ missingCost }: CaseLookback, { provisional, less }: LookbackMargin): string {
  if (missingCost > 0) {
    return ''
  }
  if (less > 0) {
    return `比報價時預估少 ${unbrokenMoney(less)}`
  }
  if (provisional) {
    return '和報價時預估的比，還看不出來'
  }
  return less < 0 ? `比報價時預估多 ${unbrokenMoney(-less)}` : '和報價時預估的一樣'
}

function biggestText(lookback: CaseLookback, less: number): string {
  const [over] = inState(lookback, 'over', 'unquoted').sort((a, b) => b.gap - a.gap)
  const [under] = inState(lookback, 'under')
  if (less <= 0 && under) {
    return over ? `不過${tradeName(over.trade)}多花了 ${unbrokenMoney(over.gap)}` : `省最多的是${tradeName(under.trade)}`
  }
  return over ? `差最多的是${tradeName(over.trade)}` : ''
}

function marginNote({ report, quotedCost, missingCost }: CaseLookback, { provisional, margin }: LookbackMargin): string {
  if (provisional) {
    return unfinishedNote
  }
  if (!report || margin.percent === null) {
    return ''
  }
  const quoted = expectedMargin(report.revenue, quotedCost, missingCost > 0)
  const compared = quoted?.percent != null ? `，${quotedMarginName}${quoted.atMost ? '最多' : ''} ${quoted.percent}%` : ''
  return `實際毛利 ${margin.percent}%${compared}（未稅${report.designFeeTotal > 0 ? '，設計費另外算' : ''}）`
}

export function lookbackStory(lookback: CaseLookback): Story {
  const figures = lookbackMargin(lookback)
  const result = resultText(figures)
  switch (lookback.reading) {
    case 'nothing':
      return { clauses: ['還沒記支出', '看不出這案賺多少'], note: '把付給師傅和材料行的錢記進來，就知道哪個工種報少了。' }
    case 'few':
      return { clauses: ['記的支出太少，看不準'], note: `報價估的成本是 ${unbrokenMoney(lookback.quotedCost)}，目前只記了 ${unbrokenMoney(lookback.spent)}。${fewText(lookback)}` }
    case 'uncosted':
      return { clauses: [result], note: '報價沒填成本，比不出哪個工種報少了。下次報價時填成本單價，做完就能對照。' }
    default:
      return { clauses: [result, comparedText(lookback, figures), biggestText(lookback, figures.less)].filter(Boolean), note: marginNote(lookback, figures) }
  }
}

function fewText(lookback: CaseLookback): string {
  const missing = inState(lookback, 'unrecorded')
  return missing.length > 0 ? `${joined(missing)}還沒有支出。` : '補齊以後再回來看。'
}

export function lookbackGaps(lookback: CaseLookback): string[] {
  if (lookback.reading === 'nothing' || lookback.reading === 'uncosted') {
    return []
  }
  const unrecorded = inState(lookback, 'unrecorded')
  const waiting = lookback.trades.filter(({ notRecorded }) => notRecorded > 0)
  const materials = lookback.trades.filter(({ materialsMissing }) => materialsMissing)
  const thin = inState(lookback, 'incomplete').filter(({ notRecorded, materialsMissing }) => notRecorded === 0 && !materialsMissing)
  const [untraded] = inState(lookback, 'untraded')
  return [
    lookback.reading === '' && unrecorded.length > 0 ? `${joined(unrecorded)}有報價但沒記支出，先照報價成本算。` : '',
    waiting.length > 0 ? `${joined(waiting)}還有 ${unbrokenMoney(waiting.reduce((sum, t) => sum + t.notRecorded, 0))} 談好或請款了，沒記成支出。` : '',
    materials.length > 0 ? `${joined(materials)}的材料費還沒記齊。` : '',
    lookback.reading === '' && thin.length > 0 ? `${joined(thin)}記的支出不到報價成本的一半，可能還沒記完。` : '',
    lookback.missingCost > 0 ? `報價有 ${lookback.missingCost} 項沒填成本，沒辦法算整案差多少。` : '',
    untraded ? `有 ${unbrokenMoney(untraded.spent)} 的支出沒寫工種，不知道該算誰的。` : '',
  ].filter(Boolean)
}

export type GapPart = { label: string; amount: number }

export function gapParts({ absorbed, saved, unrecordedCost }: Pick<CaseLookback, 'absorbed' | 'saved' | 'unrecordedCost'>): GapPart[] {
  const parts = [
    { label: '多花的工種', amount: absorbed },
    { label: '省下的工種', amount: -saved },
    { label: '支出還沒記齊的工種', amount: -unrecordedCost },
  ].filter(({ amount }) => amount !== 0)
  return parts.length > 1 || unrecordedCost > 0 ? parts : []
}

export function overQuoteTrades(lookback: CaseLookback): number {
  return lookback.trades.filter(({ state, recovered }) => recovered > 0 || state === 'over' || state === 'unquoted' || state === 'untraded').length
}

export function gapResult({ gap, unrecordedCost }: Pick<CaseLookback, 'gap' | 'unrecordedCost'>): string {
  const amount = unbrokenMoney(Math.abs(gap))
  if (gap >= 0) {
    return gap === 0 ? '剛好打平' : `${unrecordedCost > 0 ? '至少' : ''}多花 ${amount}`
  }
  return unrecordedCost > 0 ? `帳上少 ${amount}，還不能算省下` : `少花 ${amount}`
}

export type TradeVerdict = { text: string; tone: 'over' | 'under' | 'plain' | 'unknown' }

export function tradeVerdict({ state, gap, spent, quotedPrice }: LookbackTrade, readable = true): TradeVerdict {
  if (!readable && state === 'under') {
    return { text: '還看不準', tone: 'unknown' }
  }
  switch (state) {
    case 'over':
      return { text: `多花 ${unbrokenMoney(gap)}`, tone: 'over' }
    case 'unquoted':
      return { text: `沒報到 ${unbrokenMoney(spent)}`, tone: 'over' }
    case 'untraded':
      return { text: unbrokenMoney(spent), tone: 'over' }
    case 'under':
      return { text: `省 ${unbrokenMoney(-gap)}`, tone: 'under' }
    case 'even':
      return { text: '剛好', tone: 'plain' }
    case 'unrecorded':
      return { text: '沒記支出', tone: 'unknown' }
    case 'incomplete':
      return { text: '還看不準', tone: 'unknown' }
    default:
      return spent > quotedPrice && quotedPrice > 0 ? { text: '花的比售價多', tone: 'over' } : { text: '沒填成本', tone: 'unknown' }
  }
}

export function gapPercent({ gap, quotedCost }: LookbackTrade): number {
  return quotedCost > 0 ? Math.round((gap * 1000) / quotedCost) / 10 : 0
}

export function tradeFigures(trade: LookbackTrade): string {
  const spent = `花 ${unbrokenMoney(trade.spent)}`
  switch (trade.state) {
    case 'untraded':
      return '這些支出沒寫是哪個工種'
    case 'unquoted':
      return '報價沒有算這個工種'
    case 'uncosted':
      return `跟業主收 ${unbrokenMoney(trade.quotedPrice)}，${spent}`
    default:
      return `報 ${unbrokenMoney(trade.quotedCost)}，${spent}`
  }
}

export type TradeBar = { height: number; within: number; over: number; short: number; cut: boolean }

export const quoteLineAt = 60
const thickest = 30
const thinnest = 8

export function tradeBar(trade: LookbackTrade, trades: LookbackTrade[]): TradeBar {
  const largest = Math.max(1, ...trades.map(({ quotedCost }) => quotedCost))
  const most = 100 - quoteLineAt
  if (trade.quotedCost <= 0) {
    const area = (trade.spent / largest) * thickest * quoteLineAt
    const height = Math.min(thickest, Math.max(thinnest, area / most))
    const over = area / height
    return { height, within: 0, over: Math.min(most, Math.max(2, over)), short: 0, cut: over > most }
  }
  const height = Math.max(thinnest, (trade.quotedCost / largest) * thickest)
  const reach = (trade.spent / trade.quotedCost) * quoteLineAt
  const within = Math.min(reach, quoteLineAt)
  return { height, within, over: Math.min(most, Math.max(0, reach - quoteLineAt)), short: quoteLineAt - within, cut: reach > 100 }
}

export function canCompare({ state }: LookbackTrade): boolean {
  return state !== 'uncosted'
}

export function teachingTrades({ reading, trades }: CaseLookback): LookbackTrade[] {
  return reading === '' ? trades.filter(({ learned, refusal }) => learned || refusal !== 'not_over') : []
}

export function refusalText(trade: LookbackTrade): string {
  const percent = gapPercent(trade)
  switch (trade.refusal) {
    case 'too_far':
      return `花了報價成本的 ${(trade.spent / trade.quotedCost).toFixed(1)} 倍，可能多做了別的，或支出記錯工種。先看上面的支出，這次不改項目庫。`
    case 'no_items':
      return `這案的項目都用「式」報，沒有單價可以跟著改。下次整筆多抓 ${percent}%。`
    case 'up_to_date':
      return '項目庫的成本已經夠了，不用改。'
    default:
      return ''
  }
}
