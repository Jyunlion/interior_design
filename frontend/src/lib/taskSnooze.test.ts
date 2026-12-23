import { describe, expect, it } from 'vitest'
import type { TaskSnooze } from '../api/types.ts'
import type { HomeItem, HomeTask } from './homeTasks.ts'
import type { TodayTask } from './todayTasks.ts'
import { formatSnoozeDate, itemTarget, nextMonday, snoozeOptions, splitSnoozed } from './taskSnooze.ts'

const billing: TodayTask = { key: 'billing', label: '可以請款 1 期', detail: '林宅', to: '/money' }
const delay: TodayTask = { key: 'delayRisk', label: '可能延誤 2 案', detail: '林宅、陳宅' }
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
    expect(snoozeOptions({ ...delay, key: 'workOrders' }, '2026-12-19')).toHaveLength(1)
    expect(snoozeOptions(payables, '2026-12-19')).toEqual([{ label: '明天', until: '2026-12-20', date: '12/20' }])
  })
})

describe('splitSnoozed', () => {
  const item = (caseId: number, title: string, detail: string): HomeItem => ({ key: `billing-${caseId}`, name: `${title}（${detail}）`, caseId, title, detail, to: '/', count: 1 })
  const lin = item(1, '可以請款 1 期', '林宅')
  const chen = item(2, '可以請款 1 期', '陳宅')
  const row = (items: HomeItem[], label = `可以請款 ${items.length} 期`): HomeTask => ({ task: { ...billing, label, detail: items.map(({ detail }) => detail).join('、') }, group: 'billing', place: 'now', unit: '案', items })
  const until = '2026-12-21'
  const titles = (home: HomeTask, snoozes: TaskSnooze[], today = '2026-12-19') => [...splitSnoozed([home], snoozes, today).hidden].map(({ detail }) => detail)

  it('hides only the postponed case until its date', () => {
    const both = row([lin, chen])
    const snoozes = [{ ...itemTarget(both.task, lin), until }]
    expect(titles(both, snoozes)).toEqual(['林宅'])
    expect(titles(both, snoozes, '2026-12-20')).toEqual(['林宅'])
    expect(titles(both, snoozes, '2026-12-21')).toEqual([])
    expect(splitSnoozed([both], snoozes, '2026-12-19').snoozed).toEqual([{ ...snoozes[0], name: '可以請款 1 期（林宅）', title: '可以請款 1 期', detail: '林宅' }])
  })

  it('keeps a case postponed when another case joins or leaves the row, and tells cases with the same name apart', () => {
    const snoozes = [{ ...itemTarget(row([lin]).task, lin), until }]
    expect(titles(row([lin, chen]), snoozes)).toEqual(['林宅'])
    expect(titles(row([{ ...lin, key: 'billing-9', caseId: 9 }]), snoozes)).toEqual([])
  })

  it('brings a case back when what it says changes, but not because a day passed', () => {
    const steps = item(1, '設計步驟到期 2 步，剩 5 天', '林宅')
    const snoozes = [{ ...itemTarget(row([steps]).task, steps), until }]
    expect(titles(row([{ ...steps, title: '設計步驟到期 2 步，剩 4 天' }]), snoozes)).toEqual(['林宅'])
    expect(titles(row([{ ...steps, title: '設計步驟到期 3 步，剩 5 天' }]), snoozes)).toEqual([])
  })

  it('keeps honouring a whole row stored before cases could be postponed one by one', () => {
    const stored = { taskKey: 'billing', fingerprint: '可以請款 2 期|林宅、陳宅', until }
    expect(titles(row([lin, chen]), [stored])).toEqual(['林宅', '陳宅'])
    expect(splitSnoozed([row([lin, chen])], [stored], '2026-12-19').snoozed).toEqual([{ ...stored, name: '可以請款 2 期', title: '可以請款 2 期', detail: '林宅、陳宅' }])
    expect(titles(row([lin]), [stored])).toEqual([])
    expect(titles(row([lin, chen]), [stored], '2026-12-21')).toEqual([])
  })

  it('keeps the stored text within what the server accepts', () => {
    expect([...itemTarget(billing, item(1, '忠'.repeat(600), '林宅')).fingerprint]).toHaveLength(500)
  })
})

describe('formatSnoozeDate', () => {
  it('drops the year and leading zeros', () => {
    expect(formatSnoozeDate('2026-12-05')).toBe('12/5')
  })
})
