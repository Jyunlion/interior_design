import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { NextTradeNotice } from '../api/types.ts'
import NextTradeNotify from './NextTradeNotify.tsx'

const notice: NextTradeNotice = {
  assignmentId: 9, trade: '磁磚', crewName: '阿磚', startsOn: '2026-12-23', doneTrade: '防水', doneOn: '2026-12-21', doneAssignmentId: 4, doneCrewName: '阿防',
  photosMissing: [{ id: 12, name: '防水層與轉角' }, { id: 13, name: '試水水位' }],
}

function renderNotify(shown: NextTradeNotice, coverHolds?: { trade: string; names: string[] }[]) {
  const requests: string[] = []
  vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) => {
    requests.push(`${init?.method} ${url}`)
    const body = url.endsWith('/9/link') ? { token: 'tiler', coverHolds } : url.endsWith('/link') ? { token: 'waterproofer' } : {}
    return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }))
  }))
  const onChanged = vi.fn()
  render(
    <MemoryRouter>
      <NextTradeNotify caseId={2} caseName="林宅" notice={shown} onChanged={onChanged} />
    </MemoryRouter>,
  )
  fireEvent.click(screen.getByRole('button', { name: '通知下一個工種：磁磚' }))
  return { requests, onChanged }
}

async function lineText() {
  return decodeURIComponent((await screen.findByRole('link', { name: '傳到 LINE' })).getAttribute('href') ?? '')
}

describe('NextTradeNotify', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('notifies at once when no photo is missing', async () => {
    renderNotify({ ...notice, photosMissing: undefined })
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(await lineText()).toContain('您的磁磚可以照 12/23 進場')
  })

  it('names the missing photos first, and tells the tiler to wait when notified anyway', async () => {
    const { requests } = renderNotify(notice, [{ trade: '防水', names: ['防水層與轉角', '試水水位'] }])
    expect(screen.getByRole('alertdialog', { name: '照片還沒拍齊' })).toHaveTextContent('防水還有 2 項沒拍照：防水層與轉角、試水水位')
    expect(screen.getByRole('link', { name: '我自己補拍' })).toHaveAttribute('href', '/cases/2?tab=schedule#photo-list-4')
    expect(requests).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: '仍要通知' }))
    const text = await lineText()
    expect(text).toContain('先別蓋上去，等我通知。防水還沒拍照：防水層與轉角、試水水位')
    expect(text).not.toContain('可以照')
  })

  it('asks the waterproofer, not the tiler, for the photos', async () => {
    const { requests } = renderNotify(notice)
    fireEvent.click(screen.getByRole('button', { name: '請師傅補拍' }))
    const text = await lineText()
    expect(text).toContain('阿防師傅您好，「林宅」防水還有 2 項沒拍照')
    expect(text).toContain('/s/waterproofer')
    expect(requests).toEqual(['POST /api/schedule/4/link'])
  })

  it('waives the items and then writes the ordinary notice', async () => {
    const { requests, onChanged } = renderNotify(notice)
    fireEvent.click(screen.getByRole('button', { name: '不用拍了' }))
    expect(await lineText()).toContain('您的磁磚可以照 12/23 進場')
    expect(requests).toEqual(['PUT /api/photo-items/12/waived', 'PUT /api/photo-items/13/waived', 'POST /api/schedule/9/link'])
    expect(onChanged).toHaveBeenCalledOnce()
  })
})
