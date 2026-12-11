import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import PhotoUploader from './PhotoUploader.tsx'

describe('photo markup entry', () => {
  it('lets the designer open the markup sheet on an uploaded photo', () => {
    render(<PhotoUploader caseId={1} photoIds={[7]} onChange={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: '標註' }))
    expect(screen.getByRole('dialog', { name: '標註照片' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '儲存標註' })).toBeDisabled()
    expect(screen.getByRole('button', { name: '圈' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: '箭頭' }))
    expect(screen.getByRole('button', { name: '箭頭' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('is not offered on client or crew uploads', () => {
    render(<PhotoUploader upload={vi.fn()} srcFor={(id) => `/x/${id}`} photoIds={[7]} onChange={vi.fn()} />)
    expect(screen.queryByRole('button', { name: '標註' })).not.toBeInTheDocument()
  })
})
