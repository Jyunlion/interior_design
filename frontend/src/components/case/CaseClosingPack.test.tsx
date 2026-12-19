import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Case } from '../../api/types.ts'
import CaseClosingPack from './CaseClosingPack.tsx'

function stubProgressLink() {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(new Response(JSON.stringify({ token: 'tok123' }), { status: 200, headers: { 'Content-Type': 'application/json' } }))),
  )
}

describe('CaseClosingPack', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('stays hidden until the case is accepted', () => {
    const { container } = render(<CaseClosingPack caseData={{ id: 3, name: '陳宅', clientName: '', acceptedAt: null } as Case} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('prepares the closing link and offers LINE and preview', async () => {
    stubProgressLink()
    render(<CaseClosingPack caseData={{ id: 3, name: '陳宅', clientName: '王太太', acceptedAt: '2026-12-10T02:00:00Z' } as Case} />)
    fireEvent.click(screen.getByRole('button', { name: '準備結案資料連結' }))
    const line = await screen.findByRole('link', { name: '傳到 LINE' })
    expect(decodeURIComponent(line.getAttribute('href') ?? '')).toContain('/s/tok123/closing')
    expect(screen.getByRole('link', { name: '預覽結案資料' })).toHaveAttribute('href', expect.stringContaining('/s/tok123/closing'))
  })
})
