import type { EstimateComparison } from './estimateCompare.ts'
import { formatMoney } from './format.ts'

const namesShown = 4

function nameList(names: string[]): string {
  const shown = names.slice(0, namesShown).map((name) => `「${name}」`).join('')
  return names.length > namesShown ? `${shown}等 ${names.length} 項` : shown
}

function comparedAmount({ amount, taxIncluded, taxDiffers }: EstimateComparison, credited: boolean): string {
  if (credited) {
    return `設計費折抵前${taxDiffers ? '、兩邊都用未稅比' : ''}，`
  }
  return `這份報價 ${formatMoney(amount)}（${taxDiffers ? '兩邊都用未稅比' : taxIncluded ? '含稅' : '未稅'}），`
}

function totalSentence(comparison: EstimateComparison, credited: boolean): string {
  const { range, over, under } = comparison
  const compared = `${comparedAmount(comparison, credited)}比先前概算的`
  if (over > 0) {
    return `${compared}最高 ${formatMoney(range.high)} 多 ${formatMoney(over)}。`
  }
  return under > 0 ? `${compared}最低 ${formatMoney(range.low)} 少 ${formatMoney(under)}。` : ''
}

function reasonSentence({ over, groups, extras }: EstimateComparison): string {
  if (over <= 0) {
    return ''
  }
  const higher = groups.filter((group) => group.state === 'above').map((group) => group.name)
  const unlisted = extras.filter((extra) => extra.amount > 0 && !extra.excluded).map((extra) => extra.name)
  const reasons = [higher.length > 0 && `${nameList(higher)}比概算高`, unlisted.length > 0 && `${nameList(unlisted)}概算沒有列到`].filter(Boolean)
  return reasons.length > 0 ? `主要是${reasons.join('，')}。` : ''
}

function excludedSentence({ extras }: EstimateComparison): string {
  const excluded = extras.filter((extra) => extra.amount > 0 && extra.excluded)
  if (excluded.length === 0) {
    return ''
  }
  const total = excluded.reduce((sum, extra) => sum + extra.amount, 0)
  return `概算時不包含的${nameList(excluded.map((extra) => extra.name))}，這次有列進報價，共 ${formatMoney(total)}（未稅）。`
}

export function estimateExplanation(comparison: EstimateComparison, credited = false): string {
  return [totalSentence(comparison, credited), reasonSentence(comparison), excludedSentence(comparison)].join('')
}
