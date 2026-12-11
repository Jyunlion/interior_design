import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import StudioPage from './StudioPage.tsx'

const studio = {
  name: '木與光',
  phone: '',
  lineId: '',
  taxId: '',
  address: '',
  bankName: '',
  bankAccount: '',
  accountName: '',
  targetMarginPercent: 25,
}

function json(value: unknown) {
  return Promise.resolve(new Response(JSON.stringify(value), { status: 200, headers: { 'Content-Type': 'application/json' } }))
}

function stubApi(saved: unknown[]) {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/backup-status')) {
        return json({ lastExportAt: null })
      }
      if (url.includes('/calendar')) {
        return json({ token: '' })
      }
      if (init?.method === 'PUT') {
        saved.push(JSON.parse(String(init.body)))
        return json(JSON.parse(String(init.body)))
      }
      return json(studio)
    }),
  )
}

describe('StudioPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView')
  })

  it('shows the saved confirmation in the bottom action bar so the save button does not hide it', async () => {
    const saved: unknown[] = []
    stubApi(saved)
    render(
      <MemoryRouter>
        <StudioPage />
      </MemoryRouter>,
    )

    expect(await screen.findByDisplayValue('木與光')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))

    const bar = screen.getByRole('contentinfo')
    expect(await within(bar).findByRole('status')).toHaveTextContent('已儲存')
    expect(saved).toHaveLength(1)

    fireEvent.change(screen.getByLabelText('工作室名稱'), { target: { value: '木與光設計' } })
    expect(within(bar).getByRole('status')).toBeEmptyDOMElement()
  })

  it('focuses a wrong tax ID and explains it right below the field', async () => {
    const saved: unknown[] = []
    stubApi(saved)
    const scroll = vi.fn()
    HTMLElement.prototype.scrollIntoView = scroll
    render(
      <MemoryRouter>
        <StudioPage />
      </MemoryRouter>,
    )

    expect(await screen.findByDisplayValue('木與光')).toBeInTheDocument()
    const taxId = screen.getByRole('textbox', { name: /^統一編號/ })
    fireEvent.change(taxId, { target: { value: '123' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))

    const message = await screen.findByText('統一編號是 8 位數字')
    expect(taxId).toHaveAttribute('aria-describedby', message.id)
    expect(taxId).toHaveFocus()
    expect(scroll).toHaveBeenCalledWith(expect.objectContaining({ block: 'center' }))
    expect(saved).toHaveLength(0)
  })

  it('goes back to the page that sent the designer here after saving', async () => {
    const saved: unknown[] = []
    stubApi(saved)
    render(
      <MemoryRouter initialEntries={['/studio?return=%2Fquotes%2F4']}>
        <Routes>
          <Route path="/studio" element={<StudioPage />} />
          <Route path="/quotes/4" element={<p>報價頁</p>} />
        </Routes>
      </MemoryRouter>,
    )

    expect(await screen.findByDisplayValue('木與光')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '返回' })).toHaveAttribute('href', '/quotes/4')
    fireEvent.change(screen.getByLabelText('電話'), { target: { value: '0912345678' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存並回到剛才的頁面' }))
    expect(await screen.findByText('報價頁')).toBeInTheDocument()
    expect(saved).toEqual([expect.objectContaining({ phone: '0912345678' })])
  })
})
