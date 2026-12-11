import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import BackupReminder from './BackupReminder.tsx'

function stubStatus(body: unknown) {
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }))))
}

describe('BackupReminder', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('offers a download when a backup is due and hides after it', async () => {
    stubStatus({ lastExportAt: null, lastAutoBackupAt: null, due: true })
    render(<BackupReminder />)
    const download = await screen.findByRole('link', { name: '下載備份' })
    expect(download).toHaveAttribute('href', '/api/export')
    fireEvent.click(download)
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('stays hidden when no backup is due', async () => {
    stubStatus({ lastExportAt: '2026-12-01T00:00:00Z', lastAutoBackupAt: null, due: false })
    const { container } = render(<BackupReminder />)
    await waitFor(() => expect(fetch).toHaveBeenCalled())
    expect(container).toBeEmptyDOMElement()
  })

  it('counts days from the newer automatic backup when it is due', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-11T00:00:00Z'))
    stubStatus({ lastExportAt: '2026-09-01T00:00:00Z', lastAutoBackupAt: '2026-11-01T00:00:00Z', due: true })
    render(<BackupReminder />)
    expect(await screen.findByText('上次備份是 40 天前，之後有新資料，建議再下載一份。')).toBeInTheDocument()
    vi.useRealTimers()
  })
})
