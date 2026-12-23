import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, useNavigate } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ScrollToTop from './ScrollToTop.tsx'

function Buttons() {
  const navigate = useNavigate()
  return (
    <>
      <button type="button" onClick={() => void navigate('/cases/1')}>開案件</button>
      <button type="button" onClick={() => void navigate('?tab=payments', { replace: true })}>換分頁</button>
      <button type="button" onClick={() => void navigate(-1)}>返回</button>
    </>
  )
}

describe('ScrollToTop', () => {
  const scrollTo = vi.fn()

  beforeEach(() => {
    vi.stubGlobal('scrollTo', scrollTo)
    render(
      <MemoryRouter>
        <ScrollToTop />
        <Buttons />
      </MemoryRouter>,
    )
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    scrollTo.mockReset()
  })

  it('starts a newly opened page at its top', () => {
    fireEvent.click(screen.getByRole('button', { name: '開案件' }))
    expect(scrollTo).toHaveBeenCalledExactlyOnceWith(0, 0)
  })

  it('leaves the position alone when only the tab changes or on the way back', () => {
    fireEvent.click(screen.getByRole('button', { name: '換分頁' }))
    expect(scrollTo).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: '開案件' }))
    scrollTo.mockReset()
    fireEvent.click(screen.getByRole('button', { name: '換分頁' }))
    fireEvent.click(screen.getByRole('button', { name: '返回' }))
    expect(scrollTo).not.toHaveBeenCalled()
  })
})
