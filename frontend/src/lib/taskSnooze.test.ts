import { describe, expect, it } from 'vitest'
import type { TodayTask } from './todayTasks.ts'
import { formatSnoozeDate, nextMonday, snoozeFingerprint, snoozeOptions, splitSnoozed } from './taskSnooze.ts'

const billing: TodayTask = { key: 'billing', label: '可以請款 1 期', detail: '林宅', to: '/money' }
const delay: TodayTask = { key: 'delayRisk', label: '可能延誤 2 案', detail: '林宅、陳宅', focus: 'delayRisk' }
const payables: TodayTask = { key: 'payables', label: '該付款 2 筆', detail: '合計 NT$ 1', to: '/money#payables' }

describe('nextMonday', () => {
  it.each([
    ['2026-12-19', '2026-12-21'],
    ['2026-12-20', '2026-12-28'],
    ['2026-12-21', '2026-12-28'],
    ['2026-12-23', '2026-12-28'],
    ['2026-12-31', '2027-01-04'],
  ])('%s -> %s', (today, expected) => {
    expect(nextMonday(today)).toBe(expected)
  })
})

describe('snoozeOptions', () => {
  it('offers tomorrow and next Monday for ordinary tasks', () => {
    expect(snoozeOptions(billing, '2026-12-19')).toEqual([
      { label: '明天', until: '2026-12-20', date: '12/20' },
      { label: '下週一', until: '2026-12-21', date: '12/21' },
    ])
  })

  it('on Sunday offers tomorrow and the Monday a week later, never the same date', () => {
    expect(snoozeOptions(billing, '2026-12-20')).toEqual([
      { label: '明天', until: '2026-12-21', date: '12/21' },
      { label: '下週一', until: '2026-12-28', date: '12/28' },
    ])
  })

  it('never offers to snooze a crew that stopped to wait', () => {
    expect(snoozeOptions({ ...delay, key: 'crewIssuesWaiting' }, '2026-12-19')).toEqual([])
    expect(snoozeOptions({ ...delay, key: 'crewChangeDrafts' }, '2026-12-19')).toEqual([])
    expect(snoozeOptions({ ...delay, key: 'crewIssues' }, '2026-12-19')).toHaveLength(2)
  })

  it('offers only tomorrow for delay risk, payables and crews that are about to start', () => {
    expect(snoozeOptions(delay, '2026-12-19')).toEqual([{ label: '明天', until: '2026-12-20', date: '12/20' }])
    expect(snoozeOptions({ ...delay, key: 'crewResults' }, '2026-12-19')).toHaveLength(1)
    expect(snoozeOptions({ ...delay, key: 'crewReadiness' }, '2026-12-19')).toHaveLength(1)
    expect(snoozeOptions(payables, '2026-12-19')).toEqual([{ label: '明天', until: '2026-12-20', date: '12/20' }])
  })
})

describe('splitSnoozed', () => {
  const snooze = { taskKey: 'billing', fingerprint: snoozeFingerprint(billing), until: '2026-12-21' }

  it('hides a snoozed task until its date and brings it back on that day', () => {
    expect(splitSnoozed([billing, delay], [snooze], '2026-12-19')).toEqual({ visible: [delay], snoozed: [{ task: billing, until: '2026-12-21' }] })
    expect(splitSnoozed([billing, delay], [snooze], '2026-12-20').visible).toEqual([delay])
    expect(splitSnoozed([billing, delay], [snooze], '2026-12-21')).toEqual({ visible: [billing, delay], snoozed: [] })
  })

  it('shows a different occurrence of the same task', () => {
    const changed = { ...billing, label: '可以請款 2 期', detail: '林宅、陳宅' }
    expect(splitSnoozed([changed], [snooze], '2026-12-19')).toEqual({ visible: [changed], snoozed: [] })
  })
})

describe('formatSnoozeDate', () => {
  it('drops the year and leading zeros', () => {
    expect(formatSnoozeDate('2026-12-05')).toBe('12/5')
  })
})
