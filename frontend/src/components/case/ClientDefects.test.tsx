import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DefectReport } from '../../api/types.ts'
import ClientDefects from './ClientDefects.tsx'

const drawer: DefectReport = { id: 4, caseId: 7, location: '廚房', description: '櫃門關不緊', reporter: '林太太', status: 'open', reply: '', punchItemId: null, createdAt: '2026-12-25T02:00:00Z', resolvedAt: null, photoIds: [31], mark: { photoId: 31, x: 0.2, y: 0.5 } }
const paint: DefectReport = { ...drawer, id: 5, location: '主臥', description: '牆面油漆不平', photoIds: [], mark: undefined }

let reports: DefectReport[]
let sent: { path: string; body: unknown }[]
const onChanged = vi.fn()

const show = () => render(<ClientDefects of={{ id: 7, name: '林宅', clientName: '王小姐' }} items={[]} onChanged={onChanged} />)
const row = (what: string) => within(screen.getByRole('listitem', { name: new RegExp(what) }))
const bodyOf = (end: string) => sent.find(({ path }) => path.endsWith(end))?.body

beforeEach(() => {
  reports = [drawer, paint]
  sent = []
  onChanged.mockClear()
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input)
    if (init?.method === 'POST') {
      sent.push({ path, body: init.body ? JSON.parse(String(init.body)) : null })
      reports = []
    }
    return new Response(JSON.stringify(path.endsWith('/defect-reports') ? reports : path.endsWith('/acceptance') ? { holds: [], cancelled: [], token: 'acc' } : path.endsWith('/needs') ? { needs: [] } : []), { status: 200, headers: { 'Content-Type': 'application/json' } })
  }))
})

afterEach(() => vi.unstubAllGlobals())

describe('spots the client circled', () => {
  it('takes them all at once with a guessed trade each', async () => {
    show()
    const all = await screen.findByRole('button', { name: '2 處都收' })
    await waitFor(() => expect(all).toBeEnabled())
    fireEvent.click(all)
    expect(await screen.findByText('✓ 已收進缺失 2 項')).toBeInTheDocument()
    expect(bodyOf('/cases/7/defect-reports/accept')).toEqual({
      items: [
        { id: 4, location: '廚房', description: '櫃門關不緊', trade: '系統櫃' },
        { id: 5, location: '主臥', description: '牆面油漆不平', trade: '油漆' },
      ],
    })
    expect(onChanged).toHaveBeenCalled()
  })

  it('takes one with the wording and trade changed first', async () => {
    show()
    await screen.findByText('業主圈的', { exact: false })
    const drawerRow = row('櫃門關不緊')
    await waitFor(() => expect(drawerRow.getByRole('button', { name: /^收進缺失/ })).toBeEnabled())
    fireEvent.click(drawerRow.getByRole('button', { name: /^改工種和說明/ }))
    fireEvent.change(drawerRow.getByLabelText('缺失說明'), { target: { value: '鉸鏈要調' } })
    fireEvent.click(row('鉸鏈要調').getByRole('button', { name: '水電' }))
    fireEvent.click(row('鉸鏈要調').getByRole('button', { name: /^收進缺失/ }))
    await waitFor(() => expect(bodyOf('/accept')).toEqual({ items: [{ id: 4, location: '廚房', description: '鉸鏈要調', trade: '水電' }] }))
  })

  it('is not turned down without a reason, which can be one tap', async () => {
    show()
    await screen.findByText('業主圈的', { exact: false })
    fireEvent.click(screen.getByRole('button', { name: '不收：牆面油漆不平' }))
    const reply = screen.getByRole('button', { name: '回覆業主' })
    expect(reply).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: '這是正常現象，不影響使用' }))
    fireEvent.click(reply)
    await waitFor(() => expect(bodyOf('/defect-reports/5/decline')).toEqual({ reply: '這是正常現象，不影響使用' }))
  })

  it('tells the client every answer in one message, which goes away once sent', async () => {
    reports = [
      { ...drawer, status: 'accepted', punchItemId: 9, untold: true },
      { ...paint, status: 'declined', reply: '材料本來的紋路或色差', untold: true },
      { ...paint, id: 6, status: 'declined', reply: '上次說過的' },
    ]
    show()
    expect(await screen.findByText('告訴業主 2 處的回覆')).toBeInTheDocument()
    const line = screen.getByRole('link', { name: '傳到 LINE' })
    const message = decodeURIComponent(line.getAttribute('href')!)
    expect(message).toContain('您在「林宅」圈的 2 處我看過了')
    expect(message).toContain('會請師傅處理（1 處）：\n・廚房：櫃門關不緊')
    expect(message).toContain('・主臥：牆面油漆不平\n　材料本來的紋路或色差')
    expect(message).toMatch(/\/s\/acc$/)
    expect(message).not.toContain('上次說過的')
    fireEvent.click(line)
    expect(await screen.findByText('✓ 回覆已傳給業主')).toBeInTheDocument()
    expect(bodyOf('/cases/7/defect-reports/told')).toEqual({ ids: [4, 5] })
    expect(screen.queryByText(/^告訴業主/)).toBeNull()
  })

  it('can take an answer back', async () => {
    reports = [{ ...paint, status: 'declined', reply: '材料本來的紋路或色差' }]
    show()
    fireEvent.click(await screen.findByRole('button', { name: '改回待回覆：牆面油漆不平' }))
    await waitFor(() => expect(sent[0].path).toMatch(/\/defect-reports\/5\/reopen$/))
  })
})
