import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Case } from '../../api/types.ts'
import { todayInTaipei } from '../../lib/format.ts'
import SiteLogsTab from './SiteLogsTab.tsx'

const caseData = { id: 7, name: '王宅', clientName: '王先生' } as Case

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
}

describe('SiteLogsTab', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('offers this week’s progress as a LINE message', async () => {
    const log = { id: 1, caseId: 7, logDate: todayInTaipei(), summary: '泥作打底', concealedWork: false, photoIds: [], createdAt: '' }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => Promise.resolve(jsonResponse(String(input).endsWith('/site-logs') ? [log] : []))),
    )
    render(
      <MemoryRouter>
        <SiteLogsTab caseData={caseData} />
      </MemoryRouter>,
    )
    const link = await screen.findByRole('link', { name: '本週進度傳 LINE 給業主' })
    const text = new URL(link.getAttribute('href') ?? '').searchParams.get('text') ?? ''
    expect(text).toContain('王先生您好，「王宅」本週')
    expect(text).toContain('泥作打底')
    expect(screen.queryByRole('link', { name: '下載全部照片（zip）' })).toBeNull()
  })

  it('offers all photos as a zip once logs have photos', async () => {
    const log = { id: 1, caseId: 7, logDate: todayInTaipei(), summary: '泥作打底', concealedWork: false, photoIds: [3], createdAt: '' }
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => Promise.resolve(jsonResponse(String(input).endsWith('/site-logs') ? [log] : []))),
    )
    render(
      <MemoryRouter>
        <SiteLogsTab caseData={caseData} />
      </MemoryRouter>,
    )
    const link = await screen.findByRole('link', { name: '下載全部照片（zip）' })
    expect(link).toHaveAttribute('href', `/api/cases/${caseData.id}/photos.zip`)
  })
})
