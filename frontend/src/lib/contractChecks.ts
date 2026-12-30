import type { ConstructionContractInput, ContractFacts, ContractInstallment } from '../api/types.ts'
import { installmentGap } from './contracts.ts'
import { formatMoney } from './format.ts'

export type MissingPlace = 'studio' | 'case' | 'payments' | 'clientAddress'

export type BlankSlot =
  | 'payments'
  | 'clientName'
  | 'clientPhone'
  | 'siteAddress'
  | 'startOn'
  | 'finishOn'
  | 'warranty'
  | 'clientAddress'
  | 'studioName'
  | 'studioTaxId'
  | 'studioPhone'
  | 'studioAddress'

export type ContractBlank = { slot: BlankSlot; place: MissingPlace; label: string; required: boolean }

export function blankId(slot: BlankSlot): string {
  return `contract-blank-${slot}`
}

export function clauseTextId(key: number): string {
  return `contract-clause-${key}-text`
}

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

function blanksOf(place: MissingPlace, fields: [BlankSlot, string, unknown, boolean?][]): ContractBlank[] {
  return fields.filter(([, , value]) => !value).map(([slot, name, , required = false]) => ({ slot, place, label: `${required ? '先填' : '填'}${name}`, required }))
}

function paymentsBlank(facts: ContractFacts): ContractBlank[] {
  const blank = (label: string, required: boolean): ContractBlank[] => [{ slot: 'payments', place: 'payments', label, required }]
  if (facts.installments.length === 0) {
    return blank('先填付款分期', true)
  }
  const gap = installmentGap(facts)
  if (gap !== 0) {
    return blank(`先改付款分期：${gap > 0 ? '比合約總價少' : '比合約總價多'} ${formatMoney(Math.abs(gap))}`, true)
  }
  const undated = facts.installments.filter((installment) => !installment.after && !installment.retentionMonths && !momentNames.test(installment.name))
  return undated.length === 0 ? [] : blank(`填${undated.map((installment) => `「${installment.name}」`).join('')}什麼時候請款`, false)
}

export function contractBlanks(input: Pick<ConstructionContractInput, 'clientAddress'>, facts: ContractFacts): ContractBlank[] {
  return [
    ...paymentsBlank(facts),
    ...blanksOf('case', [
      ['clientName', '業主姓名', facts.client.name, true],
      ['clientPhone', '業主電話', facts.client.phone],
      ['siteAddress', '施工地址', facts.siteAddress],
      ['startOn', '預計開工日', facts.startOn],
      ['finishOn', '預計完工日', facts.finishOn],
      ['warranty', '保固月數', facts.warrantyMonths],
    ]),
    ...blanksOf('clientAddress', [['clientAddress', '業主通訊地址', input.clientAddress.trim()]]),
    ...blanksOf('studio', [
      ['studioName', '工作室名稱', facts.studio.name, true],
      ['studioTaxId', '統一編號', facts.studio.taxId],
      ['studioPhone', '工作室電話', facts.studio.phone],
      ['studioAddress', '工作室地址', facts.studio.address],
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
