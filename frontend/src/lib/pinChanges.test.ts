import { expect, it } from 'vitest'
import type { CaseCrewAssignment, CrewPinChange } from '../api/types.ts'
import { changedPlans, crewsMissingPins, missingPinsStatus, pinChangeLines, pinChangeSummary } from './pinChanges.ts'

const change = (pinId: number, over: Partial<CrewPinChange> = {}): CrewPinChange => ({
  change: 'added', pinId, kind: 'outlet', number: pinId, space: '客廳', title: '雙插', groupId: 1, documentId: 2, drawing: '平面配置圖', ...over,
})

it('says what changed on which drawing, naming at most three pins of a kind', () => {
  const lines = pinChangeLines([change(1), change(2, { space: '廚房' }), change(3), change(4), change(5, { change: 'moved', kind: 'cabinet', title: '電視櫃' }), change(6, { change: 'removed', number: 0 })])
  expect(lines).toEqual(['平面配置圖新增 4 個插座位置：1 號 客廳 雙插、2 號 廚房 雙插、3 號 客廳 雙插等', '平面配置圖移動 1 個櫃體位置：5 號 客廳 電視櫃', '平面配置圖拿掉 1 個插座位置：客廳 雙插'])
  expect(pinChangeSummary([change(1), change(2), change(3, { change: 'relinked' })])).toBe('新增 2 個插座、改標 1 個插座')
})

it('opens only the drawings where a changed pin can be seen', () => {
  expect(changedPlans([change(1), change(2), change(3, { change: 'removed', documentId: 9 })])).toEqual([{ documentId: 2, title: '平面配置圖', pinIds: [1, 2] }])
})

it('finds the crews that have not seen the pins of one drawing', () => {
  const crew = (id: number, startsOn: string, groupId: number) => ({ id, startsOn, contentChange: { pins: [change(1, { groupId })] } }) as CaseCrewAssignment
  const crews = [crew(1, '2026-12-28', 1), crew(2, '2026-12-22', 1), crew(3, '2026-12-22', 7)]
  expect(crewsMissingPins(crews, 1).map(({ id }) => id)).toEqual([2, 1])
  expect(missingPinsStatus(crews[1], 1, '2026-12-24')).toBe('施工中・圖上新增 1 個插座')
  expect(missingPinsStatus(crews[0], 1, '2026-12-24')).toMatch(/^12\/28.*進場・圖上新增 1 個插座$/)
})
