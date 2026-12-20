import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ShareView } from '../../api/types.ts'
import ConfirmForm from './ConfirmForm.tsx'

function renderForm() {
  const onConfirm = vi.fn(() => Promise.resolve({} as ShareView))
  render(<ConfirmForm label="我確認" hint="請確認" onConfirm={onConfirm} onUpdated={() => undefined} requireSignature />)
  return onConfirm
}

function press() {
  fireEvent.click(screen.getByRole('button', { name: '我確認' }))
}

function signatureError() {
  return screen.queryByText('請在框內簽名', { selector: '.error-text' })
}

describe('ConfirmForm', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('shows both missing fields beside their controls and focuses the name first', async () => {
    const onConfirm = renderForm()
    expect(screen.getByRole('button', { name: '我確認' })).toBeEnabled()
    press()
    const name = screen.getByLabelText('您的姓名')
    expect(await screen.findByText('請輸入您的姓名')).toBeInTheDocument()
    expect(signatureError()).toBeInTheDocument()
    expect(name).toHaveAttribute('aria-invalid', 'true')
    expect(name).toHaveFocus()
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('focuses the signature area when only the signature is missing and clears the error once signed', async () => {
    const context = { scale: vi.fn(), beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), stroke: vi.fn() }
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D)
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,c2ln')
    renderForm()
    fireEvent.change(screen.getByLabelText('您的姓名'), { target: { value: '王大明' } })
    press()
    expect(await screen.findByText('請在框內簽名', { selector: '.error-text' })).toBeInTheDocument()
    expect(screen.queryByText('請輸入您的姓名')).toBeNull()
    const pad = screen.getByRole('img', { name: '簽名區' })
    expect(pad.parentElement).toHaveFocus()

    fireEvent.pointerDown(pad, { pointerId: 1, clientX: 10, clientY: 10 })
    fireEvent.pointerUp(pad, { pointerId: 1 })
    expect(signatureError()).toBeNull()
  })
})
