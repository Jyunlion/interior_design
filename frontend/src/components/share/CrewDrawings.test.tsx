import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { CaseDocument } from '../../api/types.ts'
import CrewDrawings, { OwnDrawings } from './CrewDrawings.tsx'

function drawing(id: number, title: string, trades?: string[]): CaseDocument {
  return { id, caseId: 1, groupId: id, title, category: 'drawing', version: 1, contentType: 'application/pdf', size: 1, note: '', clientVisible: true, createdAt: '2026-12-09T02:00:00Z', latest: true, trades }
}

function show(drawings: CaseDocument[], doneAt: string | null = null) {
  render(<CrewDrawings token="t" crew={{ drawings, trade: '水電', doneAt }} />)
  return screen.getByRole('heading', { name: /施工圖（最新版）/ }).closest('details')!
}

describe('CrewDrawings', () => {
  it('lists untagged drawings and folds other trades away, leaving the own ones to the top', () => {
    const fold = show([drawing(1, '木作立面圖', ['木作']), drawing(2, '平面圖'), drawing(3, '配電圖', ['水電工程'])])
    expect(screen.getByRole('heading', { name: '其他施工圖（最新版）' })).toBeInTheDocument()
    expect(within(fold).getAllByRole('link', { hidden: true }).map((link) => link.textContent)).toEqual(['平面圖', '木作立面圖'])
    const others = screen.getByText('其他工種的圖（1 份）').closest('details')!
    expect(others).not.toHaveAttribute('open')
    expect(within(others).getByText(/給木作・/)).toBeInTheDocument()
  })

  it('keeps the plain closed list when nothing is tagged', () => {
    const fold = show([drawing(1, '平面圖'), drawing(2, '立面圖')])
    expect(fold).not.toHaveAttribute('open')
    expect(screen.queryByText('你要看的')).not.toBeInTheDocument()
    expect(screen.queryByText('其他施工圖')).not.toBeInTheDocument()
    expect(screen.queryByText(/其他工種的圖/)).not.toBeInTheDocument()
  })

  it('lists the own drawings in the closed fold once the crew has finished', () => {
    const fold = show([drawing(3, '配電圖', ['水電'])], '2026-12-20T02:00:00Z')
    expect(fold).not.toHaveAttribute('open')
    expect(within(fold).getByText('配電圖')).toBeInTheDocument()
  })

  it('has nothing left to list when every drawing is for this trade', () => {
    const { container } = render(<CrewDrawings token="t" crew={{ drawings: [drawing(3, '配電圖', ['水電'])], trade: '水電', doneAt: null }} />)
    expect(container).toBeEmptyDOMElement()
  })
})

describe('OwnDrawings', () => {
  const photo = { ...drawing(3, '配電圖', ['水電工程']), contentType: 'image/png' }

  it('shows an image as a thumbnail and a PDF as a labelled tile', () => {
    render(<OwnDrawings token="t" crew={{ drawings: [photo, drawing(4, '弱電圖', ['水電']), drawing(5, '平面圖')], trade: '水電', doneAt: null }} />)
    const [image, pdf, ...rest] = within(screen.getByRole('region', { name: '你要看的施工圖' })).getAllByRole('link')
    expect(rest).toEqual([])
    expect(image).toHaveAttribute('href', '/api/share/t/documents/3')
    expect(image.querySelector('img')).toHaveAttribute('src', '/api/share/t/documents/3?size=thumb')
    expect(pdf).toHaveTextContent('PDF弱電圖')
    expect(pdf.querySelector('img')).toBeNull()
  })

  it('shows the picture of a PDF whose page was already turned into one, without opening the PDF', () => {
    const turned = { ...drawing(4, '弱電圖', ['水電']), preview: 'ab12' }
    render(<OwnDrawings token="t" crew={{ drawings: [turned], trade: '水電', doneAt: null }} />)
    expect(screen.getByRole('link').querySelector('img')).toHaveAttribute('src', '/api/share/t/documents/4?size=thumb&v=ab12')
    const fold = show([{ ...drawing(6, '立面圖'), preview: 'cd34' }, drawing(7, '剖面圖')])
    expect([...fold.querySelectorAll('img')].map((image) => image.getAttribute('src'))).toEqual(['/api/share/t/documents/6?size=thumb&v=cd34'])
    expect(within(fold).getByText('PDF')).toBeInTheDocument()
  })

  it('stays away without a tagged drawing or after the work is done', () => {
    const { container, rerender } = render(<OwnDrawings token="t" crew={{ drawings: [drawing(5, '平面圖')], trade: '水電', doneAt: null }} />)
    expect(container).toBeEmptyDOMElement()
    rerender(<OwnDrawings token="t" crew={{ drawings: [photo], trade: '水電', doneAt: '2026-12-20T02:00:00Z' }} />)
    expect(container).toBeEmptyDOMElement()
  })
})
