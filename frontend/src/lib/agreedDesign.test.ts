import { describe, expect, it } from 'vitest'
import { doorOf } from '../test/spaces.ts'
import { airconOf } from '../test/spaces.ts'
import type { AgreedDesign, AgreedSelection, CabinetLine, ClientTodo, OutletLine } from '../api/types.ts'
import { settledDesign, spaceSummary } from './agreedDesign.ts'
import { outletsTotalText } from './outlets.ts'

const at = '2026-12-20T02:00:00Z'

function outlet(patch: Partial<OutletLine>): OutletLine {
  return { id: 1, addedByClient: false, space: '客廳', kind: '雙插', quantity: 1, heightCm: 30, purpose: '', note: '', clientNote: '', ...patch }
}

function cabinet(patch: Partial<CabinetLine>): CabinetLine {
  return { id: 1, addedByClient: false, space: '客廳', name: '電視櫃', kind: '系統櫃', form: '矮櫃', widthCm: 200, depthCm: 40, heightCm: 45, toCeiling: false, door: '', board: '', hardware: '', interior: '', note: '', clientNote: '', ...patch }
}

function selection(patch: Partial<AgreedSelection>): AgreedSelection {
  return { item: '壁磚', spec: '米白', photoIds: [], ...patch }
}

function design(patch: Partial<AgreedDesign>, room: Partial<AgreedDesign['spaces'][number]> = {}): AgreedDesign {
  return { spaces: [{ space: '客廳', selections: [], cabinets: [], lights: [], doors: [], aircons: [], outlets: [], ...room }], sizes: [], documents: [], ...patch }
}

function todo(patch: Partial<ClientTodo>): ClientTodo {
  return { kind: 'drawing', title: '', overdue: false, ...patch }
}

describe('settledDesign', () => {
  it('keeps selections with an open price or new options out of the settled rooms', () => {
    const found = design({}, { selections: [selection({}), selection({ item: '龍頭', spec: '金', priceOpen: true, priceSent: true }), selection({ item: '燈', spec: '白', priceOpen: true }), selection({ item: '門把', spec: '黑', reopened: true })] })
    const todos = [todo({ kind: 'selections', token: 's', count: 2, decisions: [{ location: '客廳', item: '門把', by: '' }, { location: '主浴', item: '地磚', by: '' }] }), todo({ kind: 'change_order', token: 'c', title: '#3 龍頭' })]
    const { agreed, open } = settledDesign(found, { todos })
    expect(agreed.spaces[0].selections.map(({ item }) => item)).toEqual(['壁磚'])
    expect(open.map(({ title, names, token }) => [title, names, token])).toEqual([
      ['選材 2 項等您挑', '客廳 門把（上次選黑）、主浴 地磚', 's'],
      ['選材的價差 1 件', '客廳 龍頭（金）', undefined],
      ['簽核變更單', '#3 龍頭', 'c'],
      ['選材的價差 1 件', '客廳 燈（白）', undefined],
    ])
  })

  it('treats a socket without a height as open, but a lamp outlet needs none', () => {
    const found = design({}, { outlets: [outlet({}), outlet({ id: 2, kind: '網路', heightCm: null, purpose: '電視' }), outlet({ id: 3, kind: '燈具出線', heightCm: null }), outlet({ id: 4, kind: '業主想加', heightCm: null, purpose: '掃地機' })] })
    const { agreed, open } = settledDesign(found, { todos: [], outlets: { title: '開關插座表', confirmedAt: at, token: 'o' } })
    expect(agreed.spaces[0].outlets.map(({ id }) => id)).toEqual([1, 3])
    expect(open).toMatchObject([{ title: '開關插座 2 項', names: '客廳 網路・電視（高度還沒定）、客廳 掃地機（設計師整理中）', token: 'o' }])
  })

  it('treats a door without a doorway size or a swing as open', () => {
    const doors = [doorOf(1, '房間門', '往內推，鉸鏈在左', { quantity: 2 }), doorOf(2, '穀倉門', ''), doorOf(3, '浴室門', '往外拉，鉸鏈在右', { heightCm: null }), doorOf(4, '業主想加', '', { place: '想要拉門' })]
    const { agreed, open } = settledDesign(design({}, { doors }), { todos: [], doors: { title: '室內門表', confirmedAt: at, token: 'd' } })
    expect(spaceSummary(agreed.spaces[0])).toBe('室內門 2')
    expect(open).toMatchObject([{ title: '室內門 3 項', names: '客廳 穀倉門（開向還沒定）、客廳 浴室門（尺寸還沒定）、客廳 想要拉門（設計師整理中）', token: 'd' }])
  })

  it('treats an air conditioner without a size or a drain as open', () => {
    const aircons = [airconOf(1, '壁掛式', 3600, { quantity: 2 }), airconOf(2, '吊隱式', null, { drain: '' }), airconOf(3, '業主想加', null, { place: '書房很熱' })]
    const { agreed, open } = settledDesign(design({}, { aircons }), { todos: [], aircons: { title: '冷氣配置表', confirmedAt: at, token: 'd' } })
    expect(spaceSummary(agreed.spaces[0])).toBe('冷氣 2')
    expect(open).toMatchObject([{ title: '冷氣 2 項', names: '客廳 吊隱式・床尾上方（大小、排水還沒定）、客廳 書房很熱（設計師整理中）', token: 'd' }])
  })

  it('counts outlets by quantity, the way the outlet list does', () => {
    const lines = [outlet({ quantity: 3 }), outlet({ id: 2, kind: '網路', quantity: 2 })]
    expect(spaceSummary({ ...design({}, { outlets: lines }).spaces[0] })).toBe('開關插座 5')
    expect(outletsTotalText(lines)).toBe('共 5 個：雙插 3、網路 2')
  })

  it('treats a cabinet without a size as open and drops rooms with nothing settled', () => {
    const { agreed, open } = settledDesign(design({}, { cabinets: [cabinet({ depthCm: null })] }), { todos: [] })
    expect(agreed.spaces).toEqual([])
    expect(open).toMatchObject([{ title: '櫃體 1 座', names: '客廳 電視櫃（尺寸還沒定）' }])
  })

  it('moves a list that is being revised out as a whole, once, with the link to the new version', () => {
    const documents: AgreedDesign['documents'] = [
      { kind: 'quote', title: '報價單', version: 3, at, by: '林' },
      { kind: 'outlets', title: '開關插座表', version: 1, at, by: '林', reopened: true },
      { kind: 'cabinets', title: '櫃體表', version: 1, at, by: '林', asked: true },
      { kind: 'drawings', title: '水電圖', version: 1, at, by: '林', reopened: true },
      { kind: 'drawings', title: '平面圖', version: 1, at, by: '林' },
    ]
    const todos = [todo({ kind: 'outlets', token: 'o' }), todo({ kind: 'cabinets', token: 'k', asked: true }), todo({ title: '立面圖 第 1 版', token: 'e' }), todo({ title: '水電圖 第 2 版', token: 'w' })]
    const { agreed, open } = settledDesign(design({ documents }, { outlets: [outlet({ heightCm: null, kind: '網路' })], cabinets: [cabinet({})] }), { todos })
    expect(agreed.spaces).toEqual([])
    expect(agreed.documents.map(({ title }) => title)).toEqual(['報價單', '平面圖'])
    expect(open.map(({ title, token }) => [title, token])).toEqual([['開關插座表', 'o'], ['櫃體表', 'k'], ['水電圖', 'w'], ['簽名確認圖面', 'e']])
  })

  it('lists a proposal the client wants changed as open, chosen before or not', () => {
    const asked = todo({ kind: 'proposal', title: '客廳風格 第 2 版', token: 'p', asked: true })
    const chosen = { kind: 'proposal' as const, title: '設計提案 客廳風格', detail: '純白', version: 1, at, by: '林' }
    expect(settledDesign(design({ documents: [chosen] }), { todos: [] }).agreed.documents).toEqual([chosen])
    const reopened = settledDesign(design({ documents: [{ ...chosen, reopened: true, asked: true }] }), { todos: [asked] })
    expect(reopened.agreed.documents).toEqual([])
    expect(reopened.open).toMatchObject([{ title: '設計提案 客廳風格', names: '您已請設計師修改', token: 'p' }])
    expect(settledDesign(design({}), { todos: [asked] }).open).toMatchObject([{ title: '已請設計師修改設計提案', names: '客廳風格 第 2 版', note: '改好會再請您確認。' }])
  })

  it('leaves out what is not about the design, such as payments and visits', () => {
    expect(settledDesign(design({}), { todos: [todo({ kind: 'payment', token: 'p' }), todo({ kind: 'task', id: 1 })] }).open).toEqual([])
  })
})
