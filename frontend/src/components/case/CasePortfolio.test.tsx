import { screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { serveJson } from '../../test/inspirations.ts'
import { portfolioSource } from '../../test/portfolio.ts'
import { renderInRouter } from '../../test/router.tsx'
import CasePortfolio from './CasePortfolio.tsx'

afterEach(() => vi.unstubAllGlobals())

describe('CasePortfolio', () => {
  it('業主同意公開、照片也夠時提議放進作品集', async () => {
    serveJson(() => portfolioSource())
    renderInRouter(<CasePortfolio caseId={7} />)
    expect(await screen.findByRole('link', { name: '放進作品集' })).toHaveAttribute('href', '/catalog/portfolio/new?case=7')
  })

  it.each([portfolioSource({ consent: { state: 'unknown' } }), portfolioSource({ consent: { state: 'declined' } }), portfolioSource({ worth: false })])('沒同意或照片不夠就不出聲 %#', async (source) => {
    const sent = serveJson(() => source)
    const { container } = renderInRouter(<CasePortfolio caseId={7} />)
    await waitFor(() => expect(sent).toHaveLength(1))
    expect(container).toBeEmptyDOMElement()
  })

  it('已經做成作品就連過去', async () => {
    serveJson(() => portfolioSource({ works: [{ id: 3, title: '有光的家', visible: true }] }))
    renderInRouter(<CasePortfolio caseId={7} />)
    expect(await screen.findByRole('link', { name: '有光的家（公開中）' })).toHaveAttribute('href', '/catalog/portfolio/3')
    expect(screen.queryByRole('link', { name: '放進作品集' })).not.toBeInTheDocument()
  })
})
