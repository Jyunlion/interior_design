import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Case, DesignStage } from '../../api/types.ts'
import DesignStageBlock from './DesignStageBlock.tsx'

const caseData = { id: 7, summary: {} } as Case

const stage: DesignStage = {
  steps: [
    { key: 'meet', state: 'done' },
    { key: 'estimate', state: 'passed' },
    { key: 'agreement', state: 'waiting' },
    { key: 'measure', state: 'todo', skippable: true },
    { key: 'needs', state: 'skipped', skippable: true },
    { key: 'proposal', state: 'todo', skippable: true },
    { key: 'choices', state: 'todo', skippable: true },
    { key: 'quote', state: 'todo' },
    { key: 'sign', state: 'todo' },
  ],
  next: 'measure',
}

function show(shown: DesignStage = stage) {
  const onShowTab = vi.fn()
  const onChanged = vi.fn()
  const onReturn = vi.fn()
  const block = (current: DesignStage) => (
    <MemoryRouter>
      <DesignStageBlock caseData={caseData} stage={current} onShowTab={onShowTab} onChanged={onChanged} onReturn={onReturn} />
    </MemoryRouter>
  )
  const { rerender } = render(block(shown))
  return { onShowTab, onChanged, onReturn, update: (current: DesignStage) => rerender(block(current)) }
}

const toggle = () => screen.getByRole('button', { name: /全部步驟$/ })

describe('DesignStageBlock', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('shows progress and the next step in one row until it is opened', () => {
    show()
    expect(toggle()).toHaveAccessibleName('設計階段 3/9，全部步驟')
    expect(screen.getByRole('link', { name: /下一步：丈量現場/ })).toHaveAttribute('href', '/cases/7/measurements')
    expect(screen.queryByRole('list')).not.toBeInTheDocument()

    fireEvent.click(toggle())
    expect(screen.getAllByRole('listitem').map((row) => row.textContent)).toEqual([
      '✓見面完成', '概算略過', '委託等業主回覆', '丈量還沒開始不需要', '需求不需要恢復', '提案還沒開始不需要', '插座櫃體選材還沒開始不需要', '報價還沒開始', '簽約還沒開始',
    ])
  })

  it('opens a step on the same page in its tab', () => {
    const { onShowTab } = show({ ...stage, next: 'proposal' })
    fireEvent.click(screen.getByRole('button', { name: /下一步：做設計提案/ }))
    expect(onShowTab).toHaveBeenCalledWith('proposals')
  })

  it('lists a later visit under the next step', () => {
    show({ ...stage, steps: stage.steps.map((step) => (step.key === 'meet' ? { key: 'meet', state: 'todo', on: '2026-12-30' } : step)) })
    expect(screen.getByRole('link', { name: /下一步：丈量現場/ })).toBeVisible()
    expect(screen.getByRole('link', { name: /已約：12\/30 見面，看要問的問題/ })).toHaveAttribute('href', '/cases/7/first-meeting')
  })

  it('asks for the contract while trades work, and leaves for good once it is not needed', () => {
    const building: DesignStage = { steps: [{ key: 'quote', state: 'draft', targetId: 8, skippable: true }, { key: 'sign', state: 'todo' }], next: 'quote', building: true }
    const dismissed: DesignStage = { steps: [{ key: 'quote', state: 'skipped', targetId: 8, skippable: true }, { key: 'sign', state: 'todo' }], building: true, dismissed: true }
    const { update } = show(building)
    expect(screen.getByRole('link', { name: /報價還沒簽：把報價單傳給業主/ })).toBeVisible()
    fireEvent.click(toggle())
    expect(screen.getByRole('button', { name: '報價不需要' })).toBeVisible()
    update(dismissed)
    expect(screen.getByRole('button', { name: '恢復報價' })).toBeVisible()
    cleanup()
    show(dismissed)
    expect(screen.queryByRole('region', { name: '設計階段' })).not.toBeInTheDocument()
  })

  it('says the client has the unsigned quote while trades work', () => {
    show({ steps: [{ key: 'quote', state: 'done' }, { key: 'sign', state: 'waiting' }], building: true, clientTurn: true })
    expect(screen.getByText('報價還沒簽：等業主回覆')).toBeVisible()
  })

  it('looks again when the designer comes back from LINE', () => {
    const { onReturn } = show()
    document.dispatchEvent(new Event('visibilitychange'))
    expect(onReturn).toHaveBeenCalledTimes(1)
  })

  it('marks a step as not needed, brings one back, and says when saving failed', async () => {
    const updated = { ...caseData, name: '王宅' }
    const bodies: unknown[] = []
    let status = 200
    vi.stubGlobal('fetch', vi.fn((_: RequestInfo | URL, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)))
      return Promise.resolve(new Response(JSON.stringify(status === 200 ? updated : { error: 'not_found', message: '案件不存在' }), { status, headers: { 'Content-Type': 'application/json' } }))
    }))
    const { onChanged } = show()
    fireEvent.click(toggle())
    fireEvent.click(screen.getByRole('button', { name: '丈量不需要' }))
    await waitFor(() => expect(onChanged).toHaveBeenCalledWith(updated))
    status = 404
    fireEvent.click(within(screen.getByRole('region', { name: '設計階段' })).getByRole('button', { name: '恢復需求' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('案件不存在')
    expect(bodies).toEqual([{ step: 'measure', skipped: true }, { step: 'needs', skipped: false }])
  })
})
