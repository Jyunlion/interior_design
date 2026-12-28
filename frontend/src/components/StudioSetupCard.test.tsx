import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import StudioSetupCard from './StudioSetupCard.tsx'

const empty = { name: '', phone: '', lineId: '', taxId: '', address: '', bankName: '', bankAccount: '', accountName: '', targetMarginPercent: 30 }

function stubStudio(body: unknown) {
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }))))
}

function renderCard() {
  return render(
    <MemoryRouter>
      <StudioSetupCard />
    </MemoryRouter>,
  )
}

describe('StudioSetupCard', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    localStorage.clear()
  })

  it('asks a new designer to fill the studio profile and stays dismissed', async () => {
    stubStudio(empty)
    const first = renderCard()
    expect(await screen.findByText('先填工作室資料，業主連結才會有抬頭與匯款帳號。')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '填工作室資料' })).toHaveAttribute('href', '/studio?return=%2F&need=payment')
    fireEvent.click(screen.getByRole('button', { name: '不再提醒' }))
    expect(screen.queryByRole('status')).toBeNull()
    first.unmount()

    const { container } = renderCard()
    expect(container).toBeEmptyDOMElement()
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('stays hidden once contact and bank account are filled', async () => {
    stubStudio({ ...empty, name: '木與光', phone: '0912', bankAccount: '123' })
    const { container } = renderCard()
    await waitFor(() => expect(fetch).toHaveBeenCalled())
    expect(container).toBeEmptyDOMElement()
  })
})
