import type { ConstructionContractInput, ContractFacts, ContractInstallment } from '../api/types.ts'
import { installmentGap } from './contracts.ts'
import { formatMoney } from './format.ts'

export type MissingPlace = 'studio' | 'case' | 'payments' | 'clientAddress'

export type MissingFacts = { place: MissingPlace; names: string[]; required: boolean }

const recommendedReviewDays = 7
const recommendedPayDays = 7
const delayCapLimit = 10
const recommendedWarrantyMonths = 12

const afterAcceptanceNames = /驗收|點交|保固|保留|尾款/
const beforeStartNames = /簽約|訂金|定金|頭期|開工前/
const momentNames = /前|後|完|進場|驗收|點交|簽約|保固|保留|開工|訂金|定金|尾款/

const riskyWords: [RegExp, string][] = [
  [/僅供參考|只供參考/, '「僅供參考」會讓圖面和報價失去約束力'],
  [/(放棄|拋棄|免除).{0,6}審閱/, '業主不能事先放棄審閱期'],
]

function missingFrom(place: MissingPlace, fields: [string, unknown, boolean?][]): MissingFacts[] {
  const missing = fields.filter(([, value]) => !value)
  return missing.length === 0 ? [] : [{ place, names: missing.map(([name]) => name), required: missing.some(([, , required]) => required) }]
}

function installmentsMissing(facts: ContractFacts): MissingFacts[] {
  if (facts.installments.length === 0) {
    return [{ place: 'payments', names: ['付款分期'], required: true }]
  }
  const gap = installmentGap(facts)
  if (gap !== 0) {
    return [{ place: 'payments', names: [`付款分期${gap > 0 ? '比合約總價少' : '比合約總價多'} ${formatMoney(Math.abs(gap))}`], required: true }]
  }
  const undated = facts.installments.filter((installment) => !installment.after && !installment.retentionMonths && !momentNames.test(installment.name))
  return undated.length === 0 ? [] : [{ place: 'payments', names: [`${undated.map((installment) => `「${installment.name}」`).join('')}什麼時候請款`], required: false }]
}

export function missingFacts(input: ConstructionContractInput, facts: ContractFacts): MissingFacts[] {
  return [
    ...installmentsMissing(facts),
    ...missingFrom('case', [
      ['業主姓名', facts.client.name, true],
      ['業主電話', facts.client.phone],
      ['施工地址', facts.siteAddress],
      ['預計開工日', facts.startOn],
      ['預計完工日', facts.finishOn],
      ['保固月數', facts.warrantyMonths],
    ]),
    ...missingFrom('clientAddress', [['業主通訊地址', input.clientAddress.trim()]]),
    ...missingFrom('studio', [
      ['工作室名稱', facts.studio.name, true],
      ['統一編號', facts.studio.taxId],
      ['工作室電話', facts.studio.phone],
      ['工作室地址', facts.studio.address],
    ]),
  ].sort((a, b) => Number(b.required) - Number(a.required))
}

function dayNumber(isoDate: string): number {
  return Date.parse(`${isoDate}T00:00:00Z`)
}

function progressOf(installment: ContractInstallment, { startOn, finishOn }: ContractFacts): number | null {
  if (installment.after === 'quote_confirmed' || beforeStartNames.test(installment.name)) {
    return -1
  }
  if (!installment.expectedOn || !startOn || !finishOn || finishOn <= startOn) {
    return null
  }
  return (dayNumber(installment.expectedOn) - dayNumber(startOn)) / (dayNumber(finishOn) - dayNumber(startOn))
}

const paymentCaps: { until: number; name: string; percent: number }[] = [
  { until: -1, name: '開工前', percent: 20 },
  { until: 1 / 3, name: '進度三分之一前', percent: 40 },
  { until: 2 / 3, name: '進度三分之二前', percent: 60 },
]

function earlyPayments(facts: ContractFacts): string[] {
  if (facts.total <= 0) {
    return []
  }
  const beforeAcceptance = facts.installments.filter(({ name, after, retentionMonths }) => after !== 'accepted' && !retentionMonths && !afterAcceptanceNames.test(name))
  const over = (installments: ContractInstallment[], cap: number, name: string) => {
    const paid = installments.reduce((sum, installment) => sum + installment.amount, 0)
    return (paid - facts.installments.length) * 100 > facts.total * cap ? [`${name}累計 ${Math.round((paid * 100) / facts.total)}%（建議最多 ${cap}%）`] : []
  }
  const early = paymentCaps.flatMap(({ until, name, percent }) =>
    over(
      beforeAcceptance.filter((installment) => {
        const progress = progressOf(installment, facts)
        return progress !== null && progress <= until
      }),
      percent,
      name,
    ),
  )
  return [...early, ...over(beforeAcceptance, 90, '驗收前')]
}

export function templateDifferences(input: ConstructionContractInput, facts: ContractFacts): string[] {
  const text = input.clauses.map((clause) => clause.body).join('\n')
  const early = earlyPayments(facts)
  return [
    input.reviewDays < recommendedReviewDays && `審閱期 ${input.reviewDays} 天，範本至少 ${recommendedReviewDays} 天`,
    input.payDays > 0 && input.payDays < recommendedPayDays && `請款後 ${input.payDays} 天內付款，範本至少 ${recommendedPayDays} 天`,
    (input.delayBasisPoints === 0 || input.delayCapPercent === 0) && '沒有寫晚完工的違約金',
    input.delayBasisPoints > 0 && input.delayCapPercent > delayCapLimit && `違約金上限 ${input.delayCapPercent}%，範本最多 ${delayCapLimit}%`,
    facts.warrantyMonths > 0 && facts.warrantyMonths < recommendedWarrantyMonths && `保固 ${facts.warrantyMonths} 個月，範本至少 ${recommendedWarrantyMonths} 個月`,
    early.length > 0 && `付款偏早：${early.join('、')}`,
    ...riskyWords.filter(([pattern]) => pattern.test(text)).map(([, warning]) => warning),
  ].filter((line): line is string => Boolean(line))
}
