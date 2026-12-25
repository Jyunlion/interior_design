import { describe, expect, it } from 'vitest'
import { listChanges } from './clientList.ts'
import { listRooms, nextUnopened, roomsOpenAtFirst } from './clientRooms.ts'

type Line = { id: number; space: string; text: string }

const line = (id: number, space: string, text = `第 ${id} 項`): Line => ({ id, space, text })
const changes = (before: Line[], after: Line[]) => listChanges(before, after, ({ text }) => text, (a, b) => (a.text === b.text && a.space === b.space ? [] : ['改了']))
const many = (space: string, from: number) => Array.from({ length: 6 }, (_, index) => line(from + index, space))
const firstLook = { revised: false, awaiting: true, opened: [], notes: {} }

describe('listRooms', () => {
  it('marks nothing on a first version', () => {
    expect(listRooms([line(1, '客廳')], undefined, changes)).toEqual([{ space: '客廳', lines: [line(1, '客廳')], marks: {}, changes: 0 }])
  })

  it('counts new, changed, moved and removed lines in the rooms they touch', () => {
    const before = [line(1, '客廳'), line(2, '客廳'), line(3, '主臥'), line(4, '主臥'), line(5, '書房')]
    const after = [line(1, '客廳', '換過'), line(2, '主臥'), line(4, '主臥'), line(5, '書房'), line(6, '書房')]
    const rooms = listRooms(after, before, changes).map(({ space, marks, changes: count }) => ({ space, marks, count }))
    expect(rooms).toEqual([
      { space: '客廳', marks: { 1: 'changed' }, count: 2 },
      { space: '主臥', marks: { 2: 'changed' }, count: 2 },
      { space: '書房', marks: { 6: 'new' }, count: 1 },
    ])
  })
})

describe('roomsOpenAtFirst', () => {
  const long = [...many('客廳', 1), ...many('主臥', 11), ...many('廚房', 21)]

  it('opens a short first version completely', () => {
    expect(roomsOpenAtFirst(listRooms([line(1, '客廳'), line(2, '主臥')], undefined, changes), firstLook)).toEqual(['客廳', '主臥'])
  })

  it('opens the first room not opened before, and rooms with a note being written', () => {
    const rooms = listRooms(long, undefined, changes)
    expect(roomsOpenAtFirst(rooms, firstLook)).toEqual(['客廳'])
    expect(roomsOpenAtFirst(rooms, { ...firstLook, opened: ['客廳'], notes: { 21: '高一點' } })).toEqual(['主臥', '廚房'])
    expect(roomsOpenAtFirst(rooms, { ...firstLook, awaiting: false })).toEqual([])
  })

  it('opens only the changed rooms of a revised version, however short', () => {
    const rooms = listRooms([line(1, '客廳'), line(2, '主臥', '換過')], [line(1, '客廳'), line(2, '主臥')], changes)
    expect(roomsOpenAtFirst(rooms, { ...firstLook, revised: true })).toEqual(['主臥'])
  })
})

describe('nextUnopened', () => {
  it('goes on after the current room and comes back to skipped ones', () => {
    expect(nextUnopened(['客廳', '主臥', '廚房'], ['客廳'], '客廳')).toBe('主臥')
    expect(nextUnopened(['客廳', '主臥', '廚房'], ['主臥', '廚房'], '廚房')).toBe('客廳')
    expect(nextUnopened(['客廳', '主臥'], ['客廳', '主臥'], '客廳')).toBeUndefined()
  })
})
