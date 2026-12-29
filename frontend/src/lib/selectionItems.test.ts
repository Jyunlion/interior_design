import { describe, expect, it } from 'vitest'
import type { Selection, SurfaceSchedule } from '../api/types.ts'
import { chosenLines } from './selectionItems.ts'

const selection = (id: number, more: Partial<Selection> = {}): Selection => ({ id, caseId: 1, location: '客廳', item: '地磚', spec: '冠軍 60x60 霧面灰', note: '', trade: '泥作', photoIds: [], status: 'confirmed', confirmedAt: '2026-12-20T00:00:00Z', confirmedBy: '林小姐', createdAt: '', ...more })

describe('chosenLines', () => {
  it('starts one unpriced line for each material the client chose', () => {
    const [line, ...others] = chosenLines([selection(1), selection(2, { item: '壁磚', status: 'draft', confirmedAt: null }), selection(3, { item: '吊燈', clientBuys: true })], [])
    expect(others).toEqual([])
    expect(line).toMatchObject({ space: '客廳', name: '地磚', brandModel: '冠軍 60x60 霧面灰', trade: '泥作', quantity: '1', unit: '式', unitPrice: '' })
    expect(chosenLines([selection(1, { quantityMilli: 6000, unit: '坪', location: '全室' })], [])[0]).toMatchObject({ name: '全室 地磚', quantity: '6', unit: '坪' })
  })

  it('leaves out what the quote or the surface schedule already brings', () => {
    const lines = chosenLines([selection(1)], [])
    expect(chosenLines([selection(1)], lines)).toEqual([])
    const surfaces: SurfaceSchedule = { rooms: [], choices: [], finishes: [{ id: 1, space: '客廳', surface: 'floor', part: '', widthCm: 0, heightCm: 0, selectionId: 1, material: '', wastePercent: 0, skipped: false }] }
    expect(chosenLines([selection(1)], [], surfaces)).toEqual([])
  })
})
