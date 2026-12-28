import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Need } from '../api/types.ts'
import { useNeedsGate } from '../lib/useNeedsGate.ts'
import NeedsGateNotice from './NeedsGateNotice.tsx'

const need = (id: number, change: Partial<Need> = {}): Need => ({
  id, space: '廚房', text: `需求${id}`, priority: 'must', sourceKey: '', clientNote: '', addedByClient: false, status: 'open', skipReason: '', needsReview: false, createdAt: '', ...change,
})

function Sender({ onSend }: { onSend: () => void }) {
  const gate = useNeedsGate(7)
  return (
    <MemoryRouter>
      <NeedsGateNotice gate={gate} caseId={7} document="報價" from="quotes" onSend={onSend} />
      <button type="button" onClick={() => void gate.guard(onSend)}>
        送出
      </button>
    </MemoryRouter>
  )
}

function stubNeeds(...answers: (Need[] | Error)[]) {
  const respond = vi.fn()
  for (const answer of answers) {
    if (answer instanceof Error) {
      respond.mockRejectedValueOnce(answer)
    } else {
      respond.mockResolvedValueOnce(new Response(JSON.stringify({ needs: answer }), { headers: { 'Content-Type': 'application/json' } }))
    }
  }
  vi.stubGlobal('fetch', respond)
}

function pressSend() {
  const onSend = vi.fn()
  render(<Sender onSend={onSend} />)
  fireEvent.click(screen.getByRole('button', { name: '送出' }))
  return onSend
}

describe('NeedsGateNotice', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('lists the musts nobody has dealt with and still lets the designer send', async () => {
    stubNeeds([need(1), need(2, { status: 'planned' }), need(3, { priority: 'want' }), need(4)])
    const onSend = pressSend()
    expect(await screen.findByText(/還有 2 項沒處理/)).toBeTruthy()
    expect(screen.getAllByRole('listitem').map((item) => item.firstChild?.textContent)).toEqual(['廚房：需求1', '廚房：需求4'])
    expect(screen.getByRole('link', { name: '去需求清單' })).toHaveAttribute('href', '/cases/7/needs?from=quotes')
    expect(onSend).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: '照樣傳' }))
    expect(onSend).toHaveBeenCalledOnce()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('brings the notice back into view at every press', async () => {
    const scroll = vi.fn()
    const original = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = scroll
    try {
      stubNeeds([need(1)], [need(1)])
      const onSend = pressSend()
      await screen.findByText(/還有 1 項沒處理/)
      await waitFor(() => expect(scroll).toHaveBeenCalledTimes(1))
      fireEvent.click(screen.getByRole('button', { name: '送出' }))
      await waitFor(() => expect(scroll).toHaveBeenCalledTimes(2))
      expect(onSend).not.toHaveBeenCalled()
    } finally {
      Element.prototype.scrollIntoView = original
    }
  })

  it('waits for a press after the last must is marked as planned', async () => {
    stubNeeds([need(1)], [need(1, { status: 'planned' })])
    const onSend = pressSend()
    fireEvent.click(await screen.findByRole('button', { name: '已排進設計：廚房：需求1' }))
    fireEvent.click(await screen.findByRole('button', { name: '繼續傳' }))
    expect(onSend).toHaveBeenCalledOnce()
  })

  it.each([['nothing is left', [need(1, { status: 'skipped', skipReason: '太貴' })]], ['there is no list', []]])('sends right away when %s', async (_, answer) => {
    stubNeeds(answer as Need[] | Error)
    const onSend = pressSend()
    await waitFor(() => expect(onSend).toHaveBeenCalledOnce())
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('says so when the list cannot be read, then checks again or sends as asked', async () => {
    stubNeeds(new Error('offline'), new Error('offline'), [need(1)])
    const onSend = pressSend()
    expect(await screen.findByText(/需求清單沒載入/)).toBeVisible()
    expect(onSend).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: '再試一次' }))
    await waitFor(() => expect(screen.getByRole('button', { name: '不檢查，照樣傳' })).toBeVisible())
    fireEvent.click(await screen.findByRole('button', { name: '再試一次' }))
    expect(await screen.findByText(/還有 1 項沒處理/)).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: '照樣傳' }))
    expect(onSend).toHaveBeenCalledOnce()
  })

  it('asks to avoid a dislike instead of putting it into the design', async () => {
    stubNeeds([need(1, { text: '不要開放式' })], [need(1, { text: '不要開放式', status: 'planned' })])
    pressSend()
    expect(await screen.findByText(/業主「一定不要」的需求/)).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: '已避開：廚房：不要開放式' }))
    expect(await screen.findByText(/需求都處理好了/)).toBeVisible()
  })
})
