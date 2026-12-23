import { describe, expect, it } from 'vitest'
import type { SurfaceChoice, SurfaceFinish, SurfaceSchedule } from '../api/types.ts'
import { basisText, finishDraft, gapsOf, gapsText, partsProblem, scheduleRooms, scheduleSummary, sizeText, surfaceInputs, viewSurface, withWaste } from './surfaces.ts'
import { nearChoices, suggestedInputs, suggestSurfaces } from './surfaceSuggestions.ts'

const door = { kind: 'door' as const, widthCm: 90, heightCm: 210, count: 1 }
const living = { name: '客廳', lengthCm: 500, widthCm: 400, heightCm: 280, note: '', openings: [door, { kind: 'window' as const, widthCm: 180, heightCm: 120, count: 1 }] }
const bedroom = { name: '主臥', lengthCm: 400, widthCm: 300, heightCm: 0, note: '', openings: [] }
const bath = { name: '主浴', lengthCm: 200, widthCm: 150, heightCm: 240, note: '', openings: [] }

let nextId = 0
const finish = (space: string, surface: SurfaceFinish['surface'], change: Partial<SurfaceFinish> = {}): SurfaceFinish => {
  nextId += 1
  return { id: nextId, space, surface, part: '', widthCm: 0, heightCm: 0, selectionId: 0, material: '', wastePercent: 0, skipped: false, ...change }
}
const choice = (id: number, location: string, item: string, change: Partial<SurfaceChoice> = {}): SurfaceChoice => ({ id, location, item, spec: '款式', trade: '', options: 1, status: 'confirmed', ...change })
const schedule = (change: Partial<SurfaceSchedule>): SurfaceSchedule => ({ rooms: [living, bedroom], choices: [], finishes: [], ...change })

describe('surface sizes', () => {
  it('matches a hand calculation in ping, square metres and Taiwanese feet', () => {
    const size = (surface: SurfaceFinish['surface']) => sizeText(viewSurface(schedule({}), '客廳', surface).gross ?? 0, surface)
    expect(size('floor')).toBe('6.0 坪（20.0 m²）')
    expect(size('ceiling')).toBe('6.0 坪（20.0 m²）')
    expect(size('wall')).toBe('14.0 坪（46.4 m²）')
    expect(size('skirting')).toBe('56.4 尺（17.1 m）')
    expect(basisText([living], 'wall')).toBe('周長 1800 × 高 280 cm，扣門窗 4.1 m²')
    expect(basisText([living], 'skirting')).toBe('周長 1800 cm，扣門寬 90 cm')
  })

  it('takes the part with another material out of the wall and adds waste to what is left', () => {
    const wall = viewSurface(schedule({ finishes: [finish('客廳', 'wall', { material: '白漆', wastePercent: 10 }), finish('客廳', 'wall', { part: '主牆', widthCm: 300, heightCm: 280 })] }), '客廳', 'wall')
    expect(wall.main).toMatchObject({ net: 463_500 - 84_000, amount: 417_450, state: 'own' })
    expect(wall.parts).toMatchObject([{ part: '主牆', net: 84_000, amount: 84_000, state: 'unchosen' }])
    expect(withWaste(333, 5)).toBe(350)
  })

  it('never goes below zero when the parts are larger than the surface, and says so', () => {
    const floor = viewSurface(schedule({ finishes: [finish('主臥', 'floor', { part: '地毯', widthCm: 400, heightCm: 301, material: '毯' })] }), '主臥', 'floor')
    expect(floor).toMatchObject({ overflow: true, main: { net: 0, state: 'covered' } })
  })

  it('adds up rectangles with the same room name', () => {
    expect(viewSurface(schedule({ rooms: [bedroom, bedroom] }), '主臥', 'floor').gross).toBe(240_000)
  })
})

describe('gaps', () => {
  it('counts what is not measured, not chosen and not confirmed', () => {
    const found = schedule({
      choices: [choice(1, '客廳', '地板', { status: 'waiting', options: 2 }), choice(2, '客廳', '牆面漆', { status: 'rejected' }), choice(3, '客廳', '天花', { status: 'unsigned' })],
      finishes: [finish('客廳', 'floor', { selectionId: 1 }), finish('客廳', 'wall', { selectionId: 2 }), finish('客廳', 'ceiling', { selectionId: 3 }), finish('主臥', 'skirting', { skipped: true }), finish('舊書房', 'wall', { material: '白漆' })],
    })
    const [first, second, orphan] = scheduleRooms(found)
    expect(gapsText(gapsOf(first.surfaces))).toBe('沒選 1・業主還沒確認 1・業主不喜歡 1・價差還沒簽 1')
    expect(gapsText(gapsOf(second.surfaces))).toBe('沒量 1・沒選 3')
    expect(second.surfaces[1].missing).toBe('沒填天花高')
    expect(orphan).toMatchObject({ space: '舊書房', measured: false })
    expect(gapsText(gapsOf(orphan.surfaces))).toBe('沒量 4・沒選 3')
    expect(first.surfaces[0].main.spec).toBe('2 款讓業主選')
  })

  it('says when every surface is settled', () => {
    const settled = schedule({ rooms: [bath], finishes: (['floor', 'wall', 'ceiling', 'skirting'] as const).map((surface) => finish('主浴', surface, { skipped: true })) })
    expect(scheduleSummary(settled)).toBe('1 個空間・每一面都定了')
  })
})

describe('suggestSurfaces', () => {
  const choices = [
    choice(1, '全室', '木地板'),
    choice(2, '浴室', '地壁磚'),
    choice(3, '客廳', '電視牆石材'),
    choice(4, '', '踢腳板'),
    choice(5, '主臥', '木地板'),
    choice(6, '客廳', '壁燈'),
    choice(7, '客廳', '天花板漆'),
  ]

  it('matches rooms by name and leaves wet rooms out of whole-home floors', () => {
    const found = schedule({ rooms: [living, bedroom, bath], choices, finishes: [finish('客廳', 'skirting', { skipped: true })] })
    expect(suggestSurfaces(found).map(({ space, surface, choice: { id } }) => [space, surface, id])).toEqual([
      ['客廳', 'floor', 1],
      ['客廳', 'ceiling', 7],
      ['主臥', 'floor', 5],
      ['主臥', 'skirting', 4],
      ['主浴', 'floor', 2],
      ['主浴', 'wall', 2],
    ])
  })

  it('keeps the parts already divided out', () => {
    const part = finish('主浴', 'wall', { part: '鏡櫃後面', widthCm: 80, heightCm: 70, skipped: true })
    const found = schedule({ rooms: [bath], choices, finishes: [part] })
    const wall = suggestedInputs(found, suggestSurfaces(found)).find(({ surface }) => surface === 'wall')
    expect(wall?.finishes.map(({ part: name, selectionId, skipped }) => [name, selectionId, skipped])).toEqual([['', 2, false], ['鏡櫃後面', 0, true]])
  })

  it('puts the selections of the room and the surface first', () => {
    expect(nearChoices(choices, '客廳', 'wall').map(({ id }) => id)).toEqual([3, 6])
    expect(nearChoices(choices, '客廳', 'floor').map(({ id }) => id)).toEqual([1, 3, 6])
  })
})

describe('saving', () => {
  it('copies the material to the other rooms without touching their own parts', () => {
    const other = finish('主臥', 'floor', { part: '更衣區', widthCm: 100, heightCm: 100, material: '毯' })
    const main = { part: '', widthCm: 0, heightCm: 0, selectionId: 1, material: '', wastePercent: 10, skipped: false }
    const saved = surfaceInputs(schedule({ finishes: [other] }), '客廳', 'floor', main, [], ['主臥'])
    expect(saved).toEqual([
      { space: '客廳', surface: 'floor', finishes: [main] },
      { space: '主臥', surface: 'floor', finishes: [main, { part: '更衣區', widthCm: 100, heightCm: 100, selectionId: 0, material: '毯', wastePercent: 0, skipped: false }] },
    ])
  })

  it('asks for a name and a whole-centimetre size of each part', () => {
    const part = { ...finishDraft(), part: '主牆', width: '300', height: '280' }
    expect(partsProblem([part], 'wall')).toBe('')
    expect(partsProblem([{ ...part, part: ' ' }], 'wall')).toContain('要寫名稱')
    expect(partsProblem([{ ...part, height: '2.8' }], 'wall')).toContain('寬和高')
    expect(partsProblem([{ ...part, height: '' }], 'skirting')).toBe('')
    expect(partsProblem([part, part], 'wall')).toContain('有兩塊都叫')
  })
})
