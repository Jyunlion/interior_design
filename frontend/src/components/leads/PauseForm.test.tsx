import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Lead } from '../../api/types.ts'
import { heldServer } from '../../test/heldServer.ts'
import PauseForm from './PauseForm.tsx'

describe('PauseForm', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('says what an unsigned case still owes before it is archived, and still pauses it', async () => {
    const server = heldServer({
      'GET /cases/5/payments': { body: { milestones: [], suggested: [], designFees: [{ id: 1, amount: 30000, paidAmount: 0, status: 'requested' }], advances: [], unbilledAdvances: [] } },
      'POST /cases/5/pause': { body: {} },
      'GET /': { body: [] },
    })
    const onPaused = vi.fn()
    render(<PauseForm lead={{ kind: 'case', id: 5, name: '周宅' } as unknown as Lead} onPaused={onPaused} onCancel={vi.fn()} />, { wrapper: MemoryRouter })
    expect(await screen.findByRole('group', { name: '還沒收的錢' })).toHaveTextContent('這案還有 NT$ 30,000 沒收')
    fireEvent.click(screen.getByRole('button', { name: '確定暫不進行' }))
    await waitFor(() => expect(onPaused).toHaveBeenCalled())
    expect(server.sent('POST', '/cases/5/pause')).toHaveLength(1)
  })
})
