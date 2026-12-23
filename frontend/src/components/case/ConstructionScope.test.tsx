import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ProgressStage } from '../../api/types.ts'
import ConstructionScope from './ConstructionScope.tsx'

const stage = (phase: ProgressStage['phase']): ProgressStage => ({ phase, current: [], next: [] })

function stubFetch() {
  const calls: string[] = []
  vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) => {
    calls.push(`${init?.method} ${url} ${String(init?.body)}`)
    return Promise.resolve(new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } }))
  }))
  return calls
}

const run = (action: () => Promise<unknown>) => action().then(() => true)

describe('ConstructionScope', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('names the trades without a date and lets the designer say the work is finished', async () => {
    const calls = stubFetch()
    render(<ConstructionScope caseData={{ id: 4, stage: stage('unscheduled'), unscheduledTrades: ['泥作', '廚具'] }} run={run} />)
    expect(screen.getByRole('region', { name: '還沒排的工種' })).toHaveTextContent('目前排的工班都做完了，還有 2 個工種沒排：泥作、廚具')
    fireEvent.click(screen.getByRole('button', { name: '不用再排，工程都做完了' }))
    await waitFor(() => expect(calls).toEqual(['PUT /api/cases/4/construction-finished {"finished":true}']))
  })

  it('lets the designer take it back, and stays away otherwise', async () => {
    const calls = stubFetch()
    const { rerender, container } = render(<ConstructionScope caseData={{ id: 4, stage: stage('finished'), constructionFinishedAt: '2026-12-23T02:00:00Z' }} run={run} />)
    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    await waitFor(() => expect(calls).toEqual(['PUT /api/cases/4/construction-finished {"finished":false}']))
    rerender(<ConstructionScope caseData={{ id: 4, stage: stage('finished') }} run={run} />)
    expect(container).toBeEmptyDOMElement()
    rerender(<ConstructionScope caseData={{ id: 4, stage: stage('working'), unscheduledTrades: ['泥作'] }} run={run} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('lists work added after its trade finished, even while others work, and lets the designer wave it off', async () => {
    const calls = stubFetch()
    const added = [{ trade: '木作', changeOrders: [2, 3] }]
    const { rerender } = render(<ConstructionScope caseData={{ id: 4, stage: stage('working') }} added={added} run={run} />)
    expect(screen.getByRole('region', { name: '做完後又追加的工種' })).toHaveTextContent('木作（變更單 #2、#3）')
    rerender(<ConstructionScope caseData={{ id: 4, stage: stage('unscheduled'), unscheduledTrades: ['木作'] }} added={added} run={run} />)
    expect(screen.queryByRole('region', { name: '還沒排的工種' })).toBeNull()
    rerender(<ConstructionScope caseData={{ id: 4, stage: stage('unscheduled'), unscheduledTrades: ['木作', '泥作'] }} added={added} run={run} />)
    expect(screen.getByRole('region', { name: '還沒排的工種' })).toHaveTextContent('還有 1 個工種沒排：泥作')
    fireEvent.click(screen.getByRole('button', { name: '木作不用再排' }))
    await waitFor(() => expect(calls).toEqual(['POST /api/cases/4/no-visit-needed {"trade":"木作"}']))
  })
})
