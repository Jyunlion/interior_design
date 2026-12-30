import { describe, expect, it } from 'vitest'
import type { ConstructionContractInput, ContractFacts, ContractInstallment } from '../api/types.ts'
import { sampleContract } from '../test/contract.ts'
import { contractBlanks, templateDifferences } from './contractChecks.ts'

const { facts } = sampleContract
const differences = (input: Partial<ConstructionContractInput>, changed: Partial<ContractFacts> = {}) => templateDifferences({ ...sampleContract, ...input }, { ...facts, ...changed })
const installment = (name: string, amount: number, more: Partial<ContractInstallment> = {}): ContractInstallment => ({ name, amount, after: '', trade: '', retentionMonths: 0, ...more })

describe('contractBlanks', () => {
  it('has nothing to say about a complete contract', () => {
    expect(contractBlanks(sampleContract, facts)).toEqual([])
  })

  it('lists what stops sending first, then the rest by the place that fills it', () => {
    const bare = { ...facts, client: { name: '', phone: '' }, studio: { name: '木與光', phone: '' }, siteAddress: '', startOn: '', finishOn: '', warrantyMonths: 0, installments: [] }
    expect(contractBlanks({ ...sampleContract, clientAddress: ' ' }, bare).map(({ slot, label, required }) => [slot, label, required])).toEqual([
      ['payments', '先填付款分期', true],
      ['clientName', '先填業主姓名', true],
      ['clientPhone', '填業主電話', false],
      ['siteAddress', '填施工地址', false],
      ['startOn', '填預計開工日', false],
      ['finishOn', '填預計完工日', false],
      ['warranty', '填保固月數', false],
      ['clientAddress', '填業主通訊地址', false],
      ['studioTaxId', '填統一編號', false],
      ['studioPhone', '填工作室電話', false],
      ['studioAddress', '填工作室地址', false],
    ])
  })

  it('says by how much the installments miss the contract total', () => {
    expect(contractBlanks(sampleContract, { ...facts, total: 1200000 })).toEqual([{ slot: 'payments', place: 'payments', label: '先改付款分期：比合約總價少 NT$ 200,000', required: true }])
    expect(contractBlanks(sampleContract, { ...facts, total: 900000 })[0].label).toBe('先改付款分期：比合約總價多 NT$ 100,000')
  })

  it('asks when an installment is due if neither its name nor a trigger says so', () => {
    expect(contractBlanks(sampleContract, { ...facts, installments: [installment('第二期', 500000), installment('尾款', 500000)] })).toEqual([{ slot: 'payments', place: 'payments', label: '填「第二期」什麼時候請款', required: false }])
  })
})

describe('templateDifferences', () => {
  it('is quiet for the app defaults', () => {
    expect(differences({})).toEqual([])
  })

  it('names every number that is weaker for the client than the template', () => {
    expect(differences({ reviewDays: 3, payDays: 3, delayCapPercent: 20 }, { warrantyMonths: 6 })).toEqual([
      '審閱期 3 天，範本至少 7 天',
      '請款後 3 天內付款，範本至少 7 天',
      '違約金上限 20%，範本最多 10%',
      '保固 6 個月，範本至少 12 個月',
    ])
    expect(differences({ delayBasisPoints: 0 })).toEqual(['沒有寫晚完工的違約金'])
  })

  it('adds up what is paid before the work reaches that point', () => {
    expect(differences({}, { installments: [installment('簽約款', 500000), installment('木作進場', 450000, { expectedOn: '2027-01-20' }), installment('尾款', 50000)] })).toEqual([
      '付款偏早：開工前累計 50%（建議最多 20%）、進度三分之一前累計 95%（建議最多 40%）、進度三分之二前累計 95%（建議最多 60%）、驗收前累計 95%（建議最多 90%）',
    ])
  })

  it('warns about wording that takes away what the client keeps by law', () => {
    expect(differences({ clauses: [{ title: '其他', body: '圖面僅供參考，業主同意放棄契約審閱期。' }] })).toEqual(['「僅供參考」會讓圖面和報價失去約束力', '業主不能事先放棄審閱期'])
  })
})
