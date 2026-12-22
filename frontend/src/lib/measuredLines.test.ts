import { describe, expect, it } from 'vitest'
import type { CatalogItem } from '../api/types.ts'
import { blankItem, isUnpriced, type DraftItem } from './items.ts'
import { applyPlans, basisChoices, countPlans, countText, defaultSetting, groupWorks, matchesWork, measuredWorks, planWork, type LineMode, type MeasuredWork, type WorkSetting } from './measuredLines.ts'

const living = { name: '客廳', lengthCm: 520, widthCm: 410, heightCm: 280, note: '' }
const master = { name: '主臥', lengthCm: 420, widthCm: 360, heightCm: 0, note: '' }
const spaces = [living, master]

let nextId = 0
function catalogItem(patch: Partial<CatalogItem>): CatalogItem {
  nextId += 1
  return { id: nextId, trade: '木作', name: '平釘天花板', unit: '坪', unitPrice: 3800, brandModel: '', unitCost: 2500, useCount: 1, ...patch }
}

function workNamed(works: MeasuredWork[], name: string): MeasuredWork {
  const work = works.find((candidate) => candidate.name === name)
  if (!work) {
    throw new Error(`no work ${name}`)
  }
  return work
}

function plan(work: MeasuredWork, drafts: DraftItem[] = [], mode: LineMode = 'total', setting: Partial<WorkSetting> = {}, picked = spaces) {
  return planWork(work, { basis: work.basis, ...setting }, picked, spaces, mode, drafts)
}

function existing(patch: Partial<DraftItem>): DraftItem {
  return { ...blankItem('木作'), name: '平釘天花板', unit: '坪', unitPrice: '3600', ...patch }
}

describe('measuredWorks', () => {
  it('lists measurable library items with a basis guessed from the name', () => {
    const works = measuredWorks([
      catalogItem({}),
      catalogItem({ name: '壁面磁磚打除' }),
      catalogItem({ name: '地坪磁磚鋪設', unit: 'm²' }),
      catalogItem({ name: '浴室地壁磁磚' }),
      catalogItem({ name: '木作隔間牆' }),
      catalogItem({ name: '踢腳板', unit: '尺' }),
      catalogItem({ name: '系統衣櫃', unit: '尺' }),
      catalogItem({ name: '粗清', unit: '式' }),
    ])
    const fromLibrary = works.filter((work) => work.catalogItem)
    expect(fromLibrary.map((work) => [work.name, work.basis])).toEqual([
      ['平釘天花板', 'ceiling'],
      ['壁面磁磚打除', 'wall'],
      ['地坪磁磚鋪設', 'floor'],
      ['浴室地壁磁磚', 'floorWall'],
      ['木作隔間牆', null],
      ['踢腳板', 'perimeter'],
    ])
    expect(works.filter((work) => work.name === '平釘天花板')).toHaveLength(1)
    expect(basisChoices(workNamed(works, '踢腳板'))).toEqual(['perimeter'])
    expect(basisChoices(workNamed(works, '木作隔間牆'))).toEqual(['floor', 'ceiling', 'wall', 'floorWall'])
    expect(groupWorks(works).map((group) => group.label)).toEqual(['地坪', '天花', '牆面', '地坪＋牆面', '周長', '其他'])
  })

  it.each([
    ['浴室壁地磚', 'floorWall'],
    ['地面、牆面打底', 'floorWall'],
    ['天地壁油漆', null],
    ['地下室牆面防水', null],
  ])('guesses the basis of %s', (name, basis) => {
    expect(workNamed(measuredWorks([catalogItem({ name })]), name).basis).toBe(basis)
  })

  it('keeps a common work unpriced when the library only has it by 式', () => {
    const work = workNamed(measuredWorks([catalogItem({ unit: '式', unitPrice: 80000 })]), '平釘天花板')
    expect(work).toMatchObject({ unit: '坪', catalogItem: null })
    expect(isUnpriced(applyPlans([], [plan(work)])[0])).toBe(true)
  })

  it('searches trade, name and brand', () => {
    const [work] = measuredWorks([catalogItem({ brandModel: '矽酸鈣板 6mm' })])
    expect(matchesWork(work, '矽酸 鈣')).toBe(true)
    expect(matchesWork(work, '木作')).toBe(true)
    expect(matchesWork(work, '油漆')).toBe(false)
  })
})

describe('planWork and applyPlans', () => {
  const works = measuredWorks([catalogItem({ brandModel: '矽酸鈣板' })])
  const ceiling = workNamed(works, '平釘天花板')
  const paint = workNamed(works, '壁面乳膠漆')
  const skirting = workNamed(works, '踢腳板')

  it('adds one summed line per work with the library price, unit, trade and cost', () => {
    const plans = [plan(ceiling), plan(skirting)]
    expect(countText(countPlans(plans))).toBe('加入 2 項')
    const added = applyPlans([blankItem()], plans)
    expect(added.map(({ trade, name, unit, quantity, unitPrice, unitCost, brandModel, note }) => ({ trade, name, unit, quantity, unitPrice, unitCost, brandModel, note }))).toEqual([
      { trade: '木作', name: '平釘天花板', unit: '坪', quantity: '11', unitPrice: '3800', unitCost: '2500', brandModel: '矽酸鈣板', note: '' },
      { trade: '木作', name: '踢腳板', unit: '尺', quantity: '112.9', unitPrice: '', unitCost: undefined, brandModel: '', note: '' },
    ])
  })

  it('adds one line per room and puts it in that room', () => {
    const added = applyPlans([], [plan(ceiling, [], 'perRoom')])
    expect(added.map((item) => [item.name, item.space, item.note, item.quantity])).toEqual([
      ['平釘天花板', '客廳', '', '6.4'],
      ['平釘天花板', '主臥', '', '4.6'],
    ])
  })

  it('uses m² when the library item is priced by m²', () => {
    const tile = workNamed(measuredWorks([catalogItem({ name: '壁面磁磚', unit: 'm²' })]), '壁面磁磚')
    expect(plan(tile).lines).toEqual([{ room: '', quantity: '52.1' }])
    expect(plan(tile, [], 'total', { basis: 'floor' }).lines).toEqual([{ room: '', quantity: '36.4' }])
  })

  it('sums floor and wall for 地壁 items, only in the rooms the name says', () => {
    const bath = { name: '浴室', lengthCm: 200, widthCm: 150, heightCm: 220, note: '', openings: [{ kind: 'door' as const, widthCm: 80, heightCm: 210, count: 1 }] }
    const rooms = [living, bath, { ...bath, name: '浴室 2' }]
    const tile = workNamed(measuredWorks([catalogItem({ name: '浴室地壁磁磚', unit: 'm²' })]), '浴室地壁磁磚')
    const setting = defaultSetting(tile, rooms)
    expect(setting).toEqual({ basis: 'floorWall', rooms: [1, 2] })
    expect(planWork(tile, setting, rooms, rooms, 'perRoom', []).lines).toEqual([
      { room: '浴室', quantity: '16.7' },
      { room: '浴室 2', quantity: '16.7' },
    ])
    expect(planWork(tile, setting, rooms, rooms, 'total', []).lines).toEqual([{ room: '', quantity: '33.4' }])
    expect(planWork(tile, defaultSetting(tile, spaces), spaces, spaces, 'total', []).problem).toBe('「浴室地壁磁磚」還沒選空間')
  })

  it('blocks a work without a basis or with nothing to measure', () => {
    expect(plan({ ...ceiling, basis: null }).problem).toBe('「平釘天花板」還沒選用哪種面積算')
    const noHeight = plan(paint, [], 'total', {}, [master])
    expect(noHeight.problem).toBe('「壁面乳膠漆」算出來是 0，請檢查丈量或取消勾選')
    expect(noHeight.sum?.withoutHeight).toEqual(['主臥'])
  })

  it('offers to update, add or skip when the quote already has the item', () => {
    const old = existing({ quantity: '6', trade: '木工' })
    const updating = plan(ceiling, [old])
    expect(updating).toMatchObject({ choice: 'update', choices: ['update', 'add', 'skip'], existingText: '6 坪' })
    expect(applyPlans([old], [updating])).toEqual([{ ...old, quantity: '11' }])
    expect(countText(countPlans([updating]))).toBe('更新 1 項')

    expect(applyPlans([old], [plan(ceiling, [old], 'total', { choice: 'add' })])).toHaveLength(2)
    expect(applyPlans([old], [plan(ceiling, [old], 'total', { choice: 'skip' })])).toEqual([old])
  })

  it('does not add again when the quantity is already there', () => {
    expect(plan(ceiling, [existing({ quantity: '11' })])).toMatchObject({ choice: 'skip', choices: ['add', 'skip'] })
  })

  it('updates the matching room and adds the missing one', () => {
    const old = existing({ quantity: '6', note: '客廳' })
    const perRoom = plan(ceiling, [old], 'perRoom')
    expect(countPlans([perRoom])).toEqual({ added: 1, updated: 1 })
    expect(applyPlans([old], [perRoom]).map((item) => [item.space || item.note, item.quantity])).toEqual([
      ['客廳', '6.4'],
      ['主臥', '4.6'],
    ])
    expect(plan(ceiling, [old]).choices).toEqual(['add', 'skip'])
  })

  it('puts a total of one room in that room, and updates that line the next time', () => {
    const added = applyPlans([], [plan(ceiling, [], 'total', {}, [living])])
    expect(added.map((item) => [item.space, item.quantity])).toEqual([['客廳', '6.4']])
    const outdated = [{ ...added[0], quantity: '6' }]
    const again = plan(ceiling, outdated, 'total', {}, [living])
    expect(again).toMatchObject({ choice: 'update', existingText: '客廳 6 坪' })
    expect(applyPlans(outdated, [again]).map((item) => [item.space, item.quantity])).toEqual([['客廳', '6.4']])
    expect(plan(ceiling, outdated).choices).toEqual(['add', 'skip'])
  })

  it('keeps both rooms when two share a name', () => {
    const twin = { ...master, name: '客廳' }
    const old = existing({ quantity: '6', note: '客廳' })
    const twins = planWork(ceiling, { basis: 'ceiling' }, [living, twin], [living, twin], 'perRoom', [old])
    expect(applyPlans([old], [twins]).map((item) => item.quantity)).toEqual(['6.4', '4.6'])
  })

  it('never rewrites an item with another unit, brand or a deduction', () => {
    expect(plan(ceiling, [existing({ unit: '式' })]).choices).toEqual(['add', 'skip'])
    expect(plan(ceiling, [existing({ brandModel: '石膏板' })]).choices).toEqual(['add', 'skip'])
    expect(plan(ceiling, [existing({ deduction: true })]).choices).toEqual(['add'])
    expect(plan(ceiling, [existing({ trade: '油漆' })]).choices).toEqual(['add'])
  })
})
