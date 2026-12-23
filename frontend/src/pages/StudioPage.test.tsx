import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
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

function stubApi(saved: unknown[], backupStatus: unknown = { lastExportAt: null, lastAutoBackupAt: null, due: false }) {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/backup-status')) {
        return json(backupStatus)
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
    await waitFor(() => expect(within(bar).getByRole('status')).toHaveTextContent('已儲存'))
    expect(saved).toHaveLength(1)

    fireEvent.change(screen.getByLabelText('工作室名稱'), { target: { value: '木與光設計' } })
    expect(within(bar).getByRole('status')).toBeEmptyDOMElement()
  })

  it('saves the invoice toggle, off by default', async () => {
    const saved: { issuesInvoices?: boolean }[] = []
    stubApi(saved)
    render(
      <MemoryRouter>
        <StudioPage />
      </MemoryRouter>,
    )

    const toggle = await screen.findByRole('checkbox', { name: '我會開立發票' })
    expect(toggle).not.toBeChecked()
    fireEvent.click(toggle)
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    await screen.findByText(/已儲存/)
    expect(saved[0].issuesInvoices).toBe(true)
  })

  it('saves how many days a sent quote stays valid, 30 by default', async () => {
    const saved: { quoteValidDays?: number }[] = []
    stubApi(saved)
    render(
      <MemoryRouter>
        <StudioPage />
      </MemoryRouter>,
    )

    const days = await screen.findByRole('spinbutton', { name: '報價有效天數' })
    expect(days).toHaveValue(30)
    fireEvent.change(days, { target: { value: '5' } })
    fireEvent.submit(days.closest('form')!)
    expect(await screen.findByText('報價有效天數請填 7 到 90 之間的整數')).toBeInTheDocument()
    expect(saved).toHaveLength(0)

    fireEvent.change(days, { target: { value: '14' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    await screen.findByText(/已儲存/)
    expect(saved[0].quoteValidDays).toBe(14)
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
    await vi.waitFor(() => expect(scroll).toHaveBeenCalledWith(expect.objectContaining({ block: 'center' })))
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

  it('shows the latest automatic backup with a download link', async () => {
    stubApi([], { lastExportAt: '2026-11-20T02:30:00Z', lastAutoBackupAt: '2026-12-10T23:00:00Z', due: false })
    render(
      <MemoryRouter>
        <StudioPage />
      </MemoryRouter>,
    )

    expect(await screen.findByText('最近自動備份：12/11 07:00')).toBeInTheDocument()
    expect(screen.getByText('上次下載：11/20 10:30')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '下載最近的自動備份' })).toHaveAttribute('href', '/api/backups/latest')
  })

  it('says there is no automatic backup yet', async () => {
    stubApi([])
    render(
      <MemoryRouter>
        <StudioPage />
      </MemoryRouter>,
    )

    expect(await screen.findByText('還沒有自動備份')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: '下載最近的自動備份' })).toBeNull()
  })

  it('shows the last automatic backup failure and the warning', async () => {
    stubApi([], {
      lastExportAt: null,
      lastAutoBackupAt: '2026-12-08T23:00:00Z',
      due: false,
      autoBackupHealth: 'failing',
      autoBackupDaysWithoutSuccess: 3,
      lastAutoBackupFailure: { at: '2026-12-11T00:00:00Z', error: 'store auto backup: permission denied' },
    })
    render(
      <MemoryRouter>
        <StudioPage />
      </MemoryRouter>,
    )

    expect(await screen.findByText('自動備份已經 3 天沒有成功，請檢查排程或先手動下載備份')).toBeInTheDocument()
    expect(screen.getByText('最近一次自動備份失敗：12/11 08:00，原因：store auto backup: permission denied')).toBeInTheDocument()
  })
  it('keeps the studio fields and save button hidden until the saved studio arrives so typing is not overwritten', async () => {
    let answerStudio: (() => void) | undefined
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input)
        if (url.endsWith('/api/studio')) {
          return new Promise<Response>((resolve) => {
            answerStudio = () => resolve(new Response(JSON.stringify(studio), { status: 200, headers: { 'Content-Type': 'application/json' } }))
          })
        }
        return json(url.includes('/calendar') ? { token: '' } : { lastExportAt: null, lastAutoBackupAt: null, due: false })
      }),
    )
    render(
      <MemoryRouter>
        <StudioPage />
      </MemoryRouter>,
    )

    expect(screen.getByText('載入中…')).toBeInTheDocument()
    expect(screen.queryByLabelText('工作室名稱')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '儲存' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '登出所有裝置' })).toBeInTheDocument()

    await act(async () => answerStudio?.())
    expect(await screen.findByLabelText('工作室名稱')).toHaveValue('木與光')
    expect(screen.getByRole('button', { name: '儲存' })).toBeEnabled()
  })

  it('never offers to save blank studio details when loading them failed', async () => {
    const saved: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (init?.method === 'PUT') {
          saved.push(init.body)
        }
        if (url.endsWith('/api/studio')) {
          return Promise.resolve(new Response(JSON.stringify({ error: 'down' }), { status: 500, headers: { 'Content-Type': 'application/json' } }))
        }
        return json(url.includes('/calendar') ? { token: '' } : { lastExportAt: null, lastAutoBackupAt: null, due: false })
      }),
    )
    render(
      <MemoryRouter>
        <StudioPage />
      </MemoryRouter>,
    )

    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.queryByText('載入中…')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('工作室名稱')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '儲存' })).not.toBeInTheDocument()
    expect(saved).toHaveLength(0)
  })
})
