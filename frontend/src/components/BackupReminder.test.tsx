import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { BackupStatus } from '../api/types.ts'
import BackupReminder from './BackupReminder.tsx'

const status = (fields: Partial<BackupStatus>) => ({ lastExportAt: null, lastAutoBackupAt: null, due: true, ...fields }) as BackupStatus

describe('BackupReminder', () => {
  afterEach(() => vi.useRealTimers())

  it('offers a download when a backup is due and hides after it', () => {
    render(<BackupReminder status={status({})} />)
    const download = screen.getByRole('link', { name: '下載備份' })
    expect(download).toHaveAttribute('href', '/api/export')
    fireEvent.click(download)
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('stays hidden when no backup is due', () => {
    const { container } = render(<BackupReminder status={status({ lastExportAt: '2026-12-01T00:00:00Z', due: false })} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('counts days from the newer automatic backup when it is due', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-11T00:00:00Z'))
    render(<BackupReminder status={status({ lastExportAt: '2026-09-01T00:00:00Z', lastAutoBackupAt: '2026-11-01T00:00:00Z' })} />)
    expect(screen.getByText('上次備份是 40 天前，之後有新資料，建議再下載一份。')).toBeInTheDocument()
  })
})
