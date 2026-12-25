import { act, fireEvent, render, screen } from '@testing-library/react'
import { Link, MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import SampleCaseButton from './SampleCaseButton.tsx'

function renderButton() {
  let finish: (response: Response) => void = () => undefined
  vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((resolve) => (finish = resolve))))
  render(
    <MemoryRouter initialEntries={['/']}>
      <Link to="/elsewhere">離開</Link>
      <Routes>
        <Route path="/" element={<SampleCaseButton />} />
        <Route path="/elsewhere" element={<p>別的頁面</p>} />
        <Route path="/cases/9" element={<p>範例打開了</p>} />
      </Routes>
    </MemoryRouter>,
  )
  fireEvent.click(screen.getByRole('button', { name: '看範例案件' }))
  return (status = 200) =>
    act(async () => {
      finish(new Response(JSON.stringify(status === 200 ? { id: 9 } : { error: 'internal error' }), { status, headers: { 'Content-Type': 'application/json' } }))
      await vi.advanceTimersByTimeAsync(0)
    })
}

describe('SampleCaseButton', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('says so when the sample takes longer than usual, then opens it', async () => {
    vi.useFakeTimers()
    const finish = renderButton()
    expect(screen.getByRole('button', { name: '正在準備範例，再等幾秒…' })).toBeDisabled()
    act(() => vi.advanceTimersByTime(8000))
    expect(screen.getByRole('button', { name: '還在準備，比平常久…' })).toBeDisabled()
    await finish()
    expect(screen.getByText('範例打開了')).toBeInTheDocument()
  })

  it('stays on the page the designer went to meanwhile', async () => {
    vi.useFakeTimers()
    const finish = renderButton()
    fireEvent.click(screen.getByRole('link', { name: '離開' }))
    await finish()
    expect(screen.getByText('別的頁面')).toBeInTheDocument()
  })

  it('can be tapped again after a failure', async () => {
    vi.useFakeTimers()
    const finish = renderButton()
    await finish(500)
    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '看範例案件' })).toBeEnabled()
  })
})
