import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Case } from '../../api/types.ts'
import { saveLocalMeasurements } from '../../lib/localDrafts.ts'
import { blankMeasurement } from '../../lib/measurements.ts'
import DesignOverview from './DesignOverview.tsx'

const overview = { firstMeeting: { asked: 17, settled: 0, answered: 0 }, final: { open: [], unsigned: [], settled: [], absent: [] }, nextVisit: null, meetings: 0, meetingsWaiting: 0, agreement: null, steps: { total: 0, finished: 0 }, measuredSpaces: 0, surfaceSpaces: 0, surfaceSpacesUnchosen: 0, spaces: 0, furnishings: { total: 0, ready: 0, needsStyle: 0 } }

const caseData = {
  id: 7,
  archivedAt: null,
  acceptedAt: null,
  summary: { confirmedQuoteTotal: 0 },
  designStage: { steps: [{ key: 'meet', state: 'done' }, { key: 'measure', state: 'todo', skippable: true }, { key: 'needs', state: 'skipped', skippable: true }], next: 'measure' },
} as unknown as Case

function show(answer: (url: string, init?: RequestInit) => [unknown, number], shown = caseData, nextAbove = false) {
  vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const [body, status] = answer(String(input), init)
    return Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }))
  }))
  const onChanged = vi.fn()
  const onShowTab = vi.fn()
  render(
    <MemoryRouter>
      <DesignOverview caseData={shown} onShowTab={onShowTab} onChanged={onChanged} nextAbove={nextAbove} />
    </MemoryRouter>,
  )
  return { onChanged, onShowTab }
}

describe('DesignOverview', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    window.localStorage.clear()
  })

  it('keeps every screen reachable when the states cannot be read, and says so', async () => {
    const { onShowTab } = show(() => [{ error: 'server_error', message: '系統忙碌中，請稍後再試' }, 500])
    expect(await screen.findByRole('alert')).toHaveTextContent('系統忙碌中')
    fireEvent.click(screen.getByRole('button', { name: /^圖面/ }))
    expect(screen.getByRole('link', { name: /^燈具表/ })).toBeInTheDocument()
    expect(onShowTab).toHaveBeenCalledWith('documents')
    expect(screen.getByRole('link', { name: /^丈量尺寸/ })).toHaveAttribute('href', '/cases/7/measurements')
  })

  it('puts the next step on its row with a button, and keeps what has not started one tap away', async () => {
    show(() => [{ ...overview, surfaceSpacesUnchosen: 7 }, 200])
    expect(await screen.findByRole('link', { name: '丈量現場' })).toHaveAttribute('href', '/cases/7/measurements')
    expect(screen.getByRole('link', { name: /^面材表/ })).toHaveTextContent('7 間還沒選')
    expect(screen.queryByRole('link', { name: /^燈具表/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '還有 8 項' }))
    expect(screen.getByRole('link', { name: '燈具表 還沒開始' })).toHaveAttribute('href', '/cases/7/lights')
  })

  it('shows a list that has content without opening the rest, and stays open once opened', async () => {
    const lights = { kind: 'lights', records: [{ id: 1, title: '燈具表' }] }
    show(() => [{ ...overview, spaces: 3, final: { ...overview.final, settled: [lights] } }, 200])
    expect(await screen.findByRole('link', { name: /^燈具表 ?業主已確認/ })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /^空間總覽/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /^還有 \d 項/ }))
    cleanup()
    show(() => [overview, 200])
    expect(await screen.findByRole('link', { name: /^室內門表/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '收起' }))
    expect(screen.queryByRole('link', { name: /^室內門表/ })).toBeNull()
  })

  it('leaves the next step to the button above when there is one', async () => {
    show(() => [overview, 200], caseData, true)
    expect(await screen.findByRole('link', { name: /^丈量尺寸/ })).toHaveAttribute('href', '/cases/7/measurements')
    expect(screen.queryByRole('link', { name: '丈量現場' })).not.toBeInTheDocument()
  })

  it('says when this phone still holds measurements that were not saved', async () => {
    saveLocalMeasurements(7, [], [{ ...blankMeasurement('客廳'), length: '520', width: '410' }])
    show((url) => [url.endsWith('/measurements') ? [] : overview, 200])
    expect(await screen.findByText('這台裝置有沒儲存的')).toBeInTheDocument()
  })

  it('keeps the first quote one tap away while quoting', async () => {
    const posts: string[] = []
    show((url, init) => {
      if (init?.method === 'POST') {
        posts.push(url)
        return [{ id: 9 }, 201]
      }
      return [overview, 200]
    })
    fireEvent.click(await screen.findByRole('button', { name: '建立報價' }))
    await waitFor(() => expect(posts).toEqual([expect.stringMatching(/cases\/7\/quotes$/)]))
  })

  it('leads to the quote that is already started', async () => {
    const steps = [{ key: 'quote', state: 'draft', targetId: 9 }, { key: 'sign', state: 'todo' }]
    show(() => [overview, 200], { ...caseData, designStage: { steps, next: 'quote' } } as unknown as Case)
    expect(await screen.findByRole('link', { name: '看報價單' })).toHaveAttribute('href', '/quotes/9?case=7')
  })

  it('marks a step as not needed, brings one back, and says when saving failed', async () => {
    const updated = { ...caseData, name: '王宅' }
    const bodies: unknown[] = []
    let status = 200
    const { onChanged } = show((url, init) => {
      if (!url.endsWith('/design-stage/skipped')) {
        return [overview, 200]
      }
      bodies.push(JSON.parse(String(init?.body)))
      return [status === 200 ? updated : { error: 'not_found', message: '案件不存在' }, status]
    })
    fireEvent.click(await screen.findByText(/這案不用做的步驟 1 項/))
    fireEvent.click(screen.getByRole('button', { name: '丈量', pressed: false }))
    await waitFor(() => expect(onChanged).toHaveBeenCalledWith(updated))
    status = 404
    fireEvent.click(screen.getByRole('button', { name: '需求不需要', pressed: true }))
    expect(await screen.findByRole('alert')).toHaveTextContent('案件不存在')
    expect(bodies).toEqual([{ step: 'measure', skipped: true }, { step: 'needs', skipped: false }])
  })
})
