import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CaseDocument, CrewOutletLine, ShareCrewContentUpdate, SharedPlan } from '../../api/types.ts'
import { SharedPageContext } from '../../lib/sharedPage.ts'
import CrewContentUpdate from './CrewContentUpdate.tsx'

const outlet: CrewOutletLine = { id: 1, space: '廚房', kind: '專用迴路', quantity: 1, heightCm: 90, purpose: '電鍋', note: '' }
const update: ShareCrewContentUpdate = {
  standards: { before: ['留縫 2 mm', '先排磚'], after: ['留縫 3 mm', '轉角先問我'] },
  note: { before: '先做主臥', after: '' },
  outlets: { before: [outlet], after: [{ ...outlet, heightCm: 110 }] },
  seen: 'v2',
}

function stubReply(status: number, body: unknown) {
  const fetched = vi.fn((_input: RequestInfo | URL, _init?: RequestInit) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })))
  vi.stubGlobal('fetch', fetched)
  return fetched
}

describe('CrewContentUpdate', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('lists what was changed, added and removed in one place and records that the crew read it', async () => {
    const fetched = stubReply(200, { kind: 'crew' })
    const updated = vi.fn()
    render(<CrewContentUpdate token="tok" update={update} onUpdated={updated} />)
    const region = screen.getByRole('region', { name: '設計師改了內容' })
    fireEvent.click(within(region).getByRole('heading', { name: '設計師改了內容' }))
    expect(within(region).getAllByRole('listitem').map((line) => line.textContent)).toEqual([
      '「留縫 2 mm」改成「留縫 3 mm」', '新增「轉角先問我」', '拿掉「先排磚」', '拿掉「先做主臥」', '「廚房：專用迴路（電鍋）」高度 90 cm 改成 110 cm',
    ])
    fireEvent.click(screen.getByRole('button', { name: '知道改了哪裡' }))
    await waitFor(() => expect(updated).toHaveBeenCalled())
    expect(String(fetched.mock.calls[0][0])).toContain('/share/tok/changes-seen')
    expect(JSON.parse(String(fetched.mock.calls[0][1]?.body))).toEqual({ seen: 'v2' })
  })

  it('folds a long list into one line with its size and topics, and opens a short one', () => {
    const many = Array.from({ length: 12 }, (_, index) => ({ ...outlet, id: index + 1, purpose: `用途 ${index + 1}` }))
    const show = (lines: CrewOutletLine[]) => render(<CrewContentUpdate token="tok" update={{ outlets: { before: lines, after: lines.map((one) => ({ ...one, heightCm: 110 })) }, seen: 'v2' }} onUpdated={vi.fn()} />)
    const { container, unmount } = show(many)
    expect(container.querySelector('details')).not.toHaveAttribute('open')
    expect(container.querySelector('summary')).toHaveTextContent('設計師改了內容12 項・開關插座')
    expect(screen.getAllByRole('listitem', { hidden: true })).toHaveLength(12)
    unmount()
    expect(show(many.slice(0, 3)).container.querySelector('details')).toHaveAttribute('open')
  })

  it('opens the drawing where a pin changed', () => {
    const drawing = { id: 2, groupId: 1, title: '平面配置圖', version: 1 } as CaseDocument
    const plans: SharedPlan[] = [{ documentId: 2, image: 'original', marks: [{ id: 4, number: 2, kind: 'outlet', itemId: 1, x: 0.5, y: 0.5 }], items: [] }]
    const pins: ShareCrewContentUpdate['pins'] = [{ change: 'moved', pinId: 4, kind: 'outlet', number: 2, space: '客廳', title: '雙插', groupId: 1, documentId: 2, drawing: '平面配置圖' }]
    render(<CrewContentUpdate token="tok" update={{ pins, seen: 'v2' }} plans={plans} drawings={[drawing]} onUpdated={vi.fn()} />)
    expect(screen.getByText('平面配置圖移動 1 個插座位置：2 號 客廳 雙插')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /在圖上看改了哪裡/ })).toBeInTheDocument()
  })

  it('tells a finished crew what came later, and keeps saying so after they read it', () => {
    const later = { outlets: update.outlets, seen: 'v3', afterDone: true }
    const { rerender } = render(<CrewContentUpdate token="tok" update={later} onUpdated={vi.fn()} />)
    expect(screen.getByRole('region', { name: '您回報完工時還沒看到這次修改' })).toHaveTextContent('牆還沒封的話先不要封')
    expect(screen.getByRole('button', { name: '知道改了哪裡' })).toBeInTheDocument()
    rerender(<CrewContentUpdate token="tok" update={{ ...later, seen: '' }} onUpdated={vi.fn()} />)
    expect(screen.queryByRole('button', { name: '知道改了哪裡' })).toBeNull()
    expect(screen.getByText('「廚房：專用迴路（電鍋）」高度 90 cm 改成 110 cm')).toBeInTheDocument()
  })

  it('loads the newest content when the designer changed it again meanwhile', async () => {
    stubReply(409, { error: 'content_changed', message: '內容已更新' })
    const reload = vi.fn(() => Promise.resolve())
    render(
      <SharedPageContext.Provider value={{ changed: 0, reload }}>
        <CrewContentUpdate token="tok" update={update} onUpdated={vi.fn()} />
      </SharedPageContext.Provider>,
    )
    fireEvent.click(screen.getByRole('heading', { name: '設計師改了內容' }))
    fireEvent.click(screen.getByRole('button', { name: '知道改了哪裡' }))
    expect(await screen.findByText('設計師剛剛又改了，已更新成最新的，請再看一次')).toBeInTheDocument()
    expect(reload).toHaveBeenCalledTimes(1)
  })
})
