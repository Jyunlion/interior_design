import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CareGuide } from '../api/types.ts'
import CareGuidesPage from './CareGuidesPage.tsx'

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

const defaults: CareGuide[] = [
  { trade: '水電', tips: ['不要串接延長線', '跳電先拔電器'] },
  { trade: '油漆', tips: ['一個月內勿用力擦拭'] },
]

describe('CareGuidesPage', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('edits, saves and restores the studio care guides', async () => {
    const requests: { method: string; body: unknown }[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        const body = init?.body ? JSON.parse(String(init.body)) : undefined
        requests.push({ method, body })
        if (method === 'PUT') {
          return Promise.resolve(jsonResponse((body as { guides: CareGuide[] }).guides))
        }
        return Promise.resolve(jsonResponse(defaults))
      }),
    )
    render(
      <MemoryRouter>
        <CareGuidesPage />
      </MemoryRouter>,
    )
    const tips = await screen.findAllByLabelText(/須知（一行一點/)
    expect(tips[0]).toHaveValue('不要串接延長線\n跳電先拔電器')

    fireEvent.click(screen.getByRole('button', { name: '刪除油漆的保養須知' }))
    fireEvent.click(screen.getByRole('button', { name: '＋ 新增工種' }))
    const trades = screen.getAllByLabelText('工種')
    fireEvent.change(trades[1], { target: { value: '冷氣' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    expect(await screen.findByText('「冷氣」至少寫一行保養須知')).toBeInTheDocument()

    fireEvent.change(screen.getAllByLabelText(/須知（一行一點/)[1], { target: { value: '濾網每月清洗\n\n異音請報修' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    expect(await screen.findByText(/已儲存/)).toBeInTheDocument()
    expect(requests.find((request) => request.method === 'PUT')?.body).toEqual({
      guides: [
        { trade: '水電', tips: ['不要串接延長線', '跳電先拔電器'] },
        { trade: '冷氣', tips: ['濾網每月清洗', '異音請報修'] },
      ],
    })

    fireEvent.click(screen.getByRole('button', { name: '恢復預設內容' }))
    expect(await screen.findByText('已恢復預設內容。')).toBeInTheDocument()
    expect(requests.at(-1)?.method).toBe('DELETE')
    expect(screen.getAllByLabelText('工種').map((input) => (input as HTMLInputElement).value)).toEqual(['水電', '油漆'])
  })
})
