import { expect, it } from 'vitest'
import type { MeetingChanges, NeedLine, OutletLine } from '../api/types.ts'
import { meetingChanges } from './meetingChanges.ts'

const need = (id: number, change: Partial<NeedLine>): NeedLine => ({ id, space: '玄關', text: '穿鞋椅', priority: 'want', note: '', addedByClient: false, ...change }) as NeedLine
const outlet = (id: number, change: Partial<OutletLine>): OutletLine => ({ id, space: '客廳', kind: '雙插', quantity: 1, heightCm: 30, purpose: '電視', note: '', clientNote: '', addedByClient: false, ...change }) as OutletLine

it('writes each change of the meeting in plain words under the name of its list', () => {
  const changes: MeetingChanges = {
    startedAt: '2026-12-24T06:00:00Z',
    before: { needs: [need(1, { text: '鋼琴', space: '客廳' })], outlets: [outlet(3, {})], cabinets: [], lights: [], doors: [], aircons: [], sizes: [{ id: 5, name: '冰箱', size: '' }, { id: 6, name: '沙發', size: '寬 200' }] },
    after: { needs: [need(2, {})], outlets: [outlet(3, { quantity: 2 })], cabinets: [], lights: [], doors: [], aircons: [], sizes: [{ id: 5, name: '冰箱', size: '寬 60' }, { id: 7, name: '餐桌', size: '' }] },
    proposals: [{ title: '第一版提案', option: '木質' }],
  }
  const lines = meetingChanges(changes)
  expect(lines[0]).toBe('設計提案：第一版提案當面選定「木質」')
  expect(lines[1]).toMatch(/^需求清單：新增「玄關.*穿鞋椅」$/)
  expect(lines[2]).toMatch(/^需求清單：拿掉「客廳.*鋼琴」$/)
  expect(lines[3]).toMatch(/^開關插座表：「客廳.*雙插.*」.*2/)
  expect(lines.slice(4)).toEqual(['家電家具尺寸：「冰箱」尺寸填了 寬 60', '家電家具尺寸：新增「餐桌」', '家電家具尺寸：拿掉「沙發 寬 200」'])
})
