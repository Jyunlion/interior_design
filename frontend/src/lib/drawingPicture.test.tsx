import { renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { drawing } from '../test/drawings.ts'
import { fillPicture, useSheetPicture } from './drawingPicture.ts'

const pdf = vi.hoisted(() => ({ openPdf: vi.fn(), pageImage: vi.fn() }))
const plans = vi.hoisted(() => ({ plan: vi.fn(), saveImage: vi.fn() }))

vi.mock('./pdfPage.ts', () => pdf)
vi.mock('../api/plans.ts', () => ({ plansApi: plans, planImageUrl: (id: number, image: string) => `plan-${id}-${image}` }))

const closed = vi.fn()
const picture = new Blob(['jpeg'])
const unseen = (id: number) => drawing(id, '平面圖', { contentType: 'application/pdf', preview: '' })

beforeEach(() => {
  pdf.openPdf.mockResolvedValue({ numPages: 3, loadingTask: { destroy: closed } })
  pdf.pageImage.mockResolvedValue(picture)
  plans.plan.mockResolvedValue({ image: '', page: 0 })
  plans.saveImage.mockResolvedValue({ image: 'saved' })
  URL.createObjectURL = () => 'blob:page'
  URL.revokeObjectURL = () => {}
})

afterEach(() => {
  vi.clearAllMocks()
  sessionStorage.clear()
})

describe('fillPicture', () => {
  it('makes the picture of the first page once and closes the PDF', async () => {
    expect(await fillPicture(unseen(1), () => true)).toBe('saved')
    expect(plans.saveImage).toHaveBeenCalledWith(1, picture, 1, { pages: 3, onlyMissing: true })
    expect(closed).toHaveBeenCalledOnce()
    expect(sessionStorage).toHaveLength(0)
  })

  it('uses the picture somebody already chose, and skips a tile that scrolled away', async () => {
    plans.plan.mockResolvedValue({ image: 'chosen', page: 2 })
    expect(await fillPicture(unseen(1), () => true)).toBe('chosen')
    expect(await fillPicture(unseen(2), () => false)).toBe('')
    expect(pdf.openPdf).not.toHaveBeenCalled()
  })

  it('opens one PDF at a time', async () => {
    let open = 0
    let most = 0
    pdf.openPdf.mockImplementation(async () => {
      open += 1
      most = Math.max(most, open)
      await Promise.resolve()
      return { numPages: 1, loadingTask: { destroy: () => (open -= 1) } }
    })
    await Promise.all([1, 2, 3].map((id) => fillPicture(unseen(id), () => true)))
    expect([most, pdf.openPdf.mock.calls.length]).toEqual([1, 3])
  })

  it('does not try a PDF again that broke the page before', async () => {
    pdf.pageImage.mockRejectedValue(new Error('out of memory'))
    await expect(fillPicture(unseen(1), () => true)).rejects.toThrow()
    expect(await fillPicture(unseen(1), () => true)).toBe('')
    expect(pdf.openPdf).toHaveBeenCalledOnce()
  })
})

describe('useSheetPicture', () => {
  it('shows the saved picture without opening the PDF', () => {
    const { result } = renderHook(() => useSheetPicture(drawing(1, '平面圖', { contentType: 'application/pdf', preview: 'k', page: 2, pages: 5 })))
    expect(result.current).toMatchObject({ src: 'plan-1-k', page: 2, pages: 5, failed: false })
    expect(pdf.openPdf).not.toHaveBeenCalled()
  })

  it('draws another page on the phone and saves nothing', async () => {
    const { result } = renderHook(() => useSheetPicture(drawing(1, '平面圖', { contentType: 'application/pdf', preview: 'k', page: 1 }), 3))
    await waitFor(() => expect(result.current).toMatchObject({ src: 'blob:page', page: 3, pages: 3 }))
    expect(plans.saveImage).not.toHaveBeenCalled()
  })

  it('says when a PDF makes no picture and tries again when asked', async () => {
    pdf.pageImage.mockRejectedValueOnce(new Error('broken'))
    const { result } = renderHook(() => useSheetPicture(unseen(1)))
    await waitFor(() => expect(result.current.failed).toBe(true))
    result.current.retry()
    await waitFor(() => expect(result.current.src).toBe('blob:page'))
    expect(result.current.failed).toBe(false)
  })
})
