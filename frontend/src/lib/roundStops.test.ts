import { describe, expect, it } from 'vitest'
import type { Case, Todo } from '../api/types.ts'
import { homeTasks } from './homeTasks.ts'
import { roundStops, roundView } from './roundStops.ts'
import type { RoundList } from './taskRound.ts'

const today = '2026-12-28'

function caseWith(id: number, name: string, summary: object = {}): Case {
  return { id, name, warranty: null, summary } as unknown as Case
}

function todo(id: number, caseId: number, caseName: string, title: string, dueOn = today): Todo {
  return { id, caseId, caseName, title, dueOn } as Todo
}

function listOf(cases: Case[], todos: Todo[] = []): RoundList {
  return { cases, tasks: homeTasks({ cases, todos }, today) }
}

const lin = caseWith(1, '林宅', { pendingCrewClaims: 1 })
const chen = caseWith(2, '陳宅')
const wang = caseWith(3, '王宅')
const begun = { current: ['todo-1'], passed: new Set(['todo-1']), urgentOnly: true }

describe('roundStops', () => {
  it('walks what has to be handled first before the rest, each with its case', () => {
    const stops = roundStops(listOf([lin, chen], [todo(1, 2, '陳宅', '約量尺')]))
    expect(stops.map(({ caseName, urgent }) => [caseName, urgent])).toEqual([
      ['陳宅', true],
      ['林宅', false],
    ])
  })

  it('counts things handled in the same place as one stop', () => {
    const stops = roundStops(listOf([chen], [todo(1, 2, '陳宅', '約量尺'), todo(2, 2, '陳宅', '訂磁磚')]))
    expect(stops.map(({ keys }) => keys)).toEqual([['todo-1', 'todo-2']])
  })
})

describe('roundView', () => {
  const todos = [todo(1, 2, '陳宅', '約量尺'), todo(2, 3, '王宅', '訂磁磚')]

  it('offers the next one while this one is still open, then says when it is done', () => {
    expect(roundView(listOf([lin, chen, wang], todos), begun)).toMatchObject({ kind: 'next', left: 1, done: false, stop: { caseName: '王宅' } })
    expect(roundView(listOf([lin, chen, wang], todos.slice(1)), begun)).toMatchObject({ kind: 'next', left: 1, done: true })
  })

  it('passes over something that got handled along the way', () => {
    expect(roundView(listOf([lin, chen, wang], todos.slice(0, 1)), begun)).toEqual({ kind: 'last' })
  })

  it('offers the less pressing ones after everything pressing is done', () => {
    expect(roundView(listOf([lin, chen, wang]), begun)).toMatchObject({ kind: 'urgentDone', left: 1, stop: { caseName: '林宅' } })
    expect(roundView(listOf([lin, chen, wang]), { ...begun, urgentOnly: false })).toMatchObject({ kind: 'next', left: 1, done: true })
  })

  it('ends with how many were skipped, or with everything done', () => {
    const skippedOne = { current: ['todo-2'], passed: new Set(['todo-1', 'todo-2']), urgentOnly: true }
    expect(roundView(listOf([lin, chen, wang], todos.slice(0, 1)), skippedOne)).toEqual({ kind: 'finished', skipped: 1 })
    expect(roundView(listOf([chen, wang]), begun)).toEqual({ kind: 'finished', skipped: 0 })
  })
})
