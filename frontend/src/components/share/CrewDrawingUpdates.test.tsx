import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CaseDocument, ShareCrew } from '../../api/types.ts'
import CrewDrawingUpdates from './CrewDrawingUpdates.tsx'
import { OwnDrawings, SeenDrawings } from './CrewDrawings.tsx'
import CrewSignerProvider from './CrewSignerProvider.tsx'

const drawing = { id: 12, caseId: 7, groupId: 10, title: '配電圖', category: 'drawing', version: 2, contentType: 'image/png', size: 1, note: '', clientVisible: true, createdAt: '2026-12-22T02:00:00Z', latest: true, trades: ['水電'] } as CaseDocument

function crewWith(fields: Partial<ShareCrew>): ShareCrew {
  return { trade: '水電', crewName: '阿明', confirmedBy: '', doneAt: null, drawings: [drawing], ...fields } as ShareCrew
}

const waiting = crewWith({
  drawingUpdates: [
    { documentId: 12, title: '配電圖', version: 2, updatedAt: '2026-12-22T02:00:00Z', contentType: 'image/png', changes: [{ version: 2, updatedAt: '2026-12-22T02:00:00Z', note: '廚房插座右移' }], previous: { documentId: 11, version: 1, updatedAt: '2026-12-10T02:00:00Z', contentType: 'image/png' } },
  ],
})

describe('CrewDrawingUpdates', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('shows the change with both versions and records the tap under the crew name', async () => {
    const bodies: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((_: RequestInfo | URL, init?: RequestInit) => {
        bodies.push(JSON.parse(String(init?.body)))
        return Promise.resolve(new Response(JSON.stringify({ kind: 'crew' }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    const onUpdated = vi.fn()
    render(
      <CrewSignerProvider token="tok" crew={waiting}>
        <CrewDrawingUpdates token="tok" crew={waiting} onUpdated={onUpdated} />
      </CrewSignerProvider>,
    )
    const notice = screen.getByRole('region', { name: '圖面更新了：配電圖' })
    expect(within(notice).getByText('廚房插座右移')).toBeInTheDocument()
    expect(within(notice).getByRole('link', { name: '新版・第 2 版照這張做，打開配電圖' })).toHaveAttribute('href', expect.stringContaining('/documents/12'))
    expect(within(notice).getByRole('link', { name: '舊版・第 1 版不要再用，打開配電圖' })).toHaveAttribute('href', expect.stringContaining('/documents/11'))
    fireEvent.click(within(notice).getByRole('button', { name: '我看過新版' }))
    await vi.waitFor(() => expect(onUpdated).toHaveBeenCalled())
    expect(bodies).toEqual([{ name: '阿明', documentId: 12 }])
  })

  it('lists the drawing once: in the notice first, then as seen', () => {
    const { rerender } = render(<OwnDrawings token="tok" crew={waiting} />)
    expect(screen.queryByText('你要看的施工圖')).not.toBeInTheDocument()
    rerender(<OwnDrawings token="tok" crew={crewWith({ drawingUpdates: [], drawingViews: [{ documentId: 12, at: '2026-12-22T03:05:00Z', by: '阿明' }] })} />)
    expect(screen.getByText('✓ 阿明 12/22 11:05 看過這版')).toBeInTheDocument()
  })

  it('still shows the confirmation for a drawing that is not tagged for the crew', () => {
    const seen = crewWith({ drawings: [{ ...drawing, trades: undefined }], drawingViews: [{ documentId: 12, at: '2026-12-22T03:05:00Z', by: '阿明' }] })
    render(<SeenDrawings crew={seen} />)
    expect(screen.getByText('配電圖 第 2 版：✓ 阿明 12/22 11:05 看過這版')).toBeInTheDocument()
  })
})
