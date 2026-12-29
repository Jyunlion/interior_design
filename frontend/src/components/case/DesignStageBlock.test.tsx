import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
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
  const onReturn = vi.fn()
  const block = (current: DesignStage) => (
    <MemoryRouter>
      <DesignStageBlock caseData={caseData} stage={current} onShowTab={onShowTab} onReturn={onReturn} />
    </MemoryRouter>
  )
  const { rerender } = render(block(shown))
  return { onShowTab, onReturn, update: (current: DesignStage) => rerender(block(current)) }
}

describe('DesignStageBlock', () => {
  it('shows progress and the next step without a list of its own', () => {
    show()
    expect(screen.getByRole('img', { name: '設計階段 1/9，跳過 2 步' })).toBeVisible()
    expect(screen.getByRole('link', { name: /下一步：丈量現場/ })).toHaveAttribute('href', '/cases/7/measurements')
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
  })

  it('keeps offering what was passed over, so it never looks done', () => {
    const { onShowTab, update } = show({ ...stage, next: 'choices', steps: stage.steps.map((step) => (step.key === 'agreement' ? { ...step, state: 'passed' } : step)) })
    expect(screen.getByText('還沒做：概算、委託、丈量、提案')).toBeVisible()
    fireEvent.click(screen.getByText('準備設計委託單'))
    expect(onShowTab).toHaveBeenCalledWith('design-agreement')
    update({ ...stage, steps: stage.steps.map((step) => (step.key === 'estimate' ? { ...step, state: 'done' } : step)), next: 'proposal' })
    expect(screen.getByRole('link', { name: /還沒做：丈量現場/ })).toBeVisible()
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

  it('asks for the contract while trades work, and leaves once it is not needed', () => {
    const building: DesignStage = { steps: [{ key: 'quote', state: 'draft', targetId: 8, skippable: true }, { key: 'sign', state: 'todo' }], next: 'quote', building: true }
    const dismissed: DesignStage = { steps: [{ key: 'quote', state: 'skipped', targetId: 8, skippable: true }, { key: 'sign', state: 'todo' }], building: true, dismissed: true }
    const { update } = show(building)
    expect(screen.getByRole('link', { name: /報價還沒簽：把報價單傳給業主/ })).toBeVisible()
    update(dismissed)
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
})
