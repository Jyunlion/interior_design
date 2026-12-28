import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'
import { paidBatchOf } from '../lib/expenses.ts'
import { heldServer } from '../test/heldServer.ts'
import { payableOf } from '../test/payouts.ts'
import PaymentNotice from './PaymentNotice.tsx'

afterEach(() => vi.unstubAllGlobals())

it('remembers that the crew was told once the notice is sent, not when it is put off', () => {
  const server = heldServer({ 'PUT /pay-notices': { body: null } })
  const items = [payableOf(1, '阿明', 1000), payableOf(2, '阿明', 2000)]
  render(
    <MemoryRouter>
      <PaymentNotice batch={paidBatchOf(items, '2026-12-25')} doneLabel="先不用" onDone={() => undefined} />
    </MemoryRouter>,
  )
  fireEvent.click(screen.getByRole('button', { name: '先不用' }))
  expect(server.sent('PUT', '/pay-notices')).toHaveLength(0)
  fireEvent.click(screen.getByRole('link', { name: '傳到 LINE' }))
  expect(server.sent('PUT', '/pay-notices').map(({ body }) => body)).toEqual([{ expenseIds: [1, 2], state: 'told' }])
})
