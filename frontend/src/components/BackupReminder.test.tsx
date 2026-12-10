import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import BackupReminder from './BackupReminder.tsx'

function stubStatus(body: unknown) {
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }))))
}

describe('BackupReminder', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('offers a download when a backup is due and hides after it', async () => {
    stubStatus({ lastExportAt: null, due: true })
    render(<BackupReminder />)
    const download = await screen.findByRole('link', { name: '下載備份' })
    expect(download).toHaveAttribute('href', '/api/export')
    fireEvent.click(download)
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('stays hidden when no backup is due', async () => {
    stubStatus({ lastExportAt: '2026-12-01T00:00:00Z', due: false })
    const { container } = render(<BackupReminder />)
    await waitFor(() => expect(fetch).toHaveBeenCalled())
    expect(container).toBeEmptyDOMElement()
  })
})
