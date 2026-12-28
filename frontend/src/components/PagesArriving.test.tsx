import { render, screen, waitFor } from '@testing-library/react'
import { startTransition, Suspense, useState } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import PagesArriving from './PagesArriving.tsx'

const later = vi.hoisted(() => {
  let arrive: (pages: object) => void = () => {}
  const arrival = new Promise<object>((resolve) => {
    arrive = resolve
  })
  const pages = {
    arrived: false,
    arrival: () => {
      queueMicrotask(() => {
        pages.arrived = true
        arrive({})
      })
      return arrival
    },
  }
  return pages
})

vi.mock('../laterPages.ts', () => ({ arrivedPages: () => (later.arrived ? {} : undefined), laterPagesArrival: later.arrival }))

afterEach(() => vi.restoreAllMocks())

function OpensLater({ onArrived }: { onArrived: () => void }) {
  const [opened, setOpened] = useState(false)
  return (
    <Suspense fallback={<p>載入中…</p>}>
      {opened ? <PagesArriving onArrived={onArrived} /> : <button type="button" ref={(button) => button?.addEventListener('open', () => startTransition(() => setOpened(true)))} />}
    </Suspense>
  )
}

it('waits for the pages in the same way when they arrive in the middle of drawing', async () => {
  const complaints = vi.spyOn(console, 'error')
  const onArrived = vi.fn()
  render(<OpensLater onArrived={onArrived} />)
  screen.getByRole('button').dispatchEvent(new Event('open'))
  await waitFor(() => expect(onArrived).toHaveBeenCalledOnce())
  expect(complaints.mock.calls.flat().map(String).join()).not.toMatch(/use\(\)/)
})
