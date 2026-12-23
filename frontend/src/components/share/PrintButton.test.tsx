import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import PrintButton from './PrintButton.tsx'

const lineOnIphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari Line/14.19.0'

describe('PrintButton', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('prints in a normal browser', () => {
    const onPrint = vi.fn()
    render(<PrintButton onPrint={onPrint}>列印／存成 PDF</PrintButton>)
    fireEvent.click(screen.getByRole('button', { name: '列印／存成 PDF' }))
    expect(onPrint).toHaveBeenCalledTimes(1)
    expect(screen.queryByText(/LINE/)).toBeNull()
  })

  it('tells people inside LINE to open their browser instead of offering a button that does nothing', () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(lineOnIphone)
    render(<PrintButton onPrint={vi.fn()}>列印／存成 PDF</PrintButton>)
    expect(screen.queryByRole('button')).toBeNull()
    expect(screen.getByText('LINE 裡無法列印或存成 PDF，請點右上角「⋯」選「以預設瀏覽器開啟」')).toBeInTheDocument()
  })
})
