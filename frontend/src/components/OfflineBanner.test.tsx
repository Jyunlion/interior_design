import { act, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import OfflineBanner from './OfflineBanner.tsx'

describe('OfflineBanner', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('appears while offline and hides when the connection returns', () => {
    const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
    render(<OfflineBanner />, { wrapper: MemoryRouter })
    expect(screen.queryByRole('status')).not.toBeInTheDocument()

    onLine.mockReturnValue(false)
    act(() => {
      window.dispatchEvent(new Event('offline'))
    })
    expect(screen.getByRole('status')).toHaveTextContent('目前離線')
    expect(screen.getByRole('status')).toHaveTextContent('請先不要關閉頁面')

    onLine.mockReturnValue(true)
    act(() => {
      window.dispatchEvent(new Event('online'))
    })
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('says a walk is kept on the phone', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    render(
      <MemoryRouter initialEntries={['/cases/7/walk']}>
        <OfflineBanner />
      </MemoryRouter>,
    )
    expect(screen.getByRole('status')).toHaveTextContent('目前離線：這裡記的先留在這支手機，連上後自動存')
    expect(screen.getByRole('status')).not.toHaveTextContent('其他資料')
  })
})
