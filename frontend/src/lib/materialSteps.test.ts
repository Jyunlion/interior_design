import { describe, expect, it } from 'vitest'
import type { OpenMaterialOrder, UndecidedMaterial } from '../api/types.ts'
import { materialSteps, todayAt } from './materialSteps.ts'
import { orderedMaterial, type SiteMaterial } from './siteMaterials.ts'

const today = '2026-12-19'
const order = (over: Partial<OpenMaterialOrder>) => orderedMaterial({ id: 1, caseId: 7, caseName: '', caseAddress: '', item: '地磚', vendor: '', note: '', trade: '泥作', orderedOn: '2026-12-10', expectedOn: '', arrivedOn: '', crewStartsOn: '', warnings: [], expenseId: null, expenseAmount: 0, selectionId: null, createdAt: '', ...over }, today)
const choice = (over: Partial<UndecidedMaterial>): SiteMaterial => ({ stage: 'choose', key: 'c', caseId: 7, vendor: '', neededOn: '', holdsUp: false, late: false, waits: false, choice: { selectionId: 1, caseId: 7, caseName: '', location: '', item: '磚', trade: '泥作', crewStartsOn: '', decideBy: '', redo: false, due: false, ...over } })
const line = (material: SiteMaterial) => materialSteps(material, today).map(({ name, day, done, late }) => [name, day.slice(5), done && '✓', late].filter(Boolean).join(' '))

describe('materialSteps', () => {
  it('runs from deciding to the crew, and marks what has passed', () => {
    expect(line(choice({ decideBy: '2026-12-15', orderBy: '2026-12-22', crewStartsOn: '2027-01-05' }))).toEqual(['決定 12-15 晚 4 天', '下訂 12-22', '進場 01-05'])
    expect(line(choice({ decideBy: '2026-12-25', crewStartsOn: '2027-01-05', placement: 'furniture' }))).toEqual(['決定 12-25', '擺場 01-05'])
    expect(line(choice({}))).toEqual([])
  })

  it('puts a delivery that misses the crew behind it, and says so once the crew is in without it', () => {
    expect(line(order({ expectedOn: '2026-12-25', crewStartsOn: '2026-12-23' }))).toEqual(['下訂 12-10 ✓', '進場 12-23', '到貨 12-25 晚 2 天'])
    expect(line(order({ expectedOn: '2026-12-22', crewStartsOn: '2026-12-19' }))).toEqual(['下訂 12-10 ✓', '進場 12-19 料還沒到', '到貨 12-22 晚 3 天'])
    expect(line(order({ expectedOn: '2026-12-17' }))).toEqual(['下訂 12-10 ✓', '到貨 12-17 晚 2 天'])
  })

  it('leaves an unknown day open before the crew, and draws nothing with no day ahead', () => {
    expect(line(order({ crewStartsOn: '2026-12-23' }))).toEqual(['下訂 12-10 ✓', '到貨', '進場 12-23'])
    expect(line(order({}))).toEqual([])
  })

  it('stands today on its own day, between two others, or outside them', () => {
    const at = (material: SiteMaterial, day = today) => todayAt(materialSteps(material, day), day)
    const tiles = order({ expectedOn: '2026-12-22', crewStartsOn: '2026-12-26' })
    expect(at(tiles, '2026-12-22')).toBeCloseTo(0.5)
    expect(at(tiles)).toBeGreaterThan(1 / 6)
    expect(at(tiles)).toBeLessThan(0.5)
    expect(at(tiles, '2026-12-30')).toBeGreaterThan(5 / 6)
    expect(at(choice({ decideBy: '2026-12-25', crewStartsOn: '2027-01-05' }))).toBeLessThan(0.25)
  })
})
