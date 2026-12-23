import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { ShareClientItem, ShareClientItemSize } from '../../api/types.ts'
import ClientItemSizes from './ClientItemSizes.tsx'

const blank: ShareClientItemSize = { plan: '', brandModel: '', widthMm: 0, depthMm: 0, heightMm: 0, voltage: '', photoIds: [], gaps: ['plan', 'width', 'depth', 'height'], revision: 0, used: false }

function item(id: number, name: string, size: Partial<ShareClientItemSize> = {}): ShareClientItem {
  return { id, name, quantity: 1, specNote: '', neededBy: '', trade: '', status: 'pending', dueSoon: false, overdue: false, sizeOnly: true, size: { ...blank, ...size } }
}

afterEach(() => vi.unstubAllGlobals())

function stubReply(status: number, body: unknown) {
  const sent: unknown[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn((_url: string, init: RequestInit) => {
      sent.push(JSON.parse(String(init.body)))
      return Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }))
    }),
  )
  return sent
}

const row = (name: string) => screen.getByText(name).closest('li') as HTMLElement

it('asks about a height typed in millimetres before saving one item', async () => {
  const sent = stubReply(200, { kind: 'progress' })
  const onUpdated = vi.fn()
  render(<ClientItemSizes token="t" items={[item(4, '冰箱'), item(5, '床')]} onUpdated={onUpdated} />)
  expect(screen.getByText('還缺 2 項')).toBeInTheDocument()
  fireEvent.click(within(row('冰箱')).getByText('填寫'))
  const form = within(row('冰箱'))
  fireEvent.click(form.getByRole('button', { name: '沿用舊的' }))
  fireEvent.change(form.getByLabelText('高'), { target: { value: '1800' } })
  fireEvent.click(form.getByRole('button', { name: '儲存' }))
  expect(form.getByRole('alert')).toHaveTextContent('高寫 1800：是不是 180 公分？')
  expect(form.queryByRole('button', { name: /沒錯/ })).toBeNull()
  expect(sent).toEqual([])
  fireEvent.click(form.getByRole('button', { name: '改成 180 公分' }))
  fireEvent.click(form.getByRole('button', { name: '不知道' }))
  fireEvent.click(form.getByRole('button', { name: '儲存' }))
  await waitFor(() => expect(onUpdated).toHaveBeenCalled())
  expect(sent).toEqual([{ plan: 'keep', brandModel: '', widthMm: 0, depthMm: 0, heightMm: 1800, voltage: 'unknown', photoIds: [], seen: 0 }])
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('「冰箱」已儲存，還有 2 項沒填好'))
})

it('lets the client finish with an item that is not decided yet', () => {
  render(<ClientItemSizes token="t" items={[item(5, '電視', { plan: 'undecided' })]} onUpdated={vi.fn()} />)
  expect(screen.getByText('都回覆了')).toBeInTheDocument()
  expect(row('電視')).toHaveTextContent('✓ 已回覆，決定後再回來填')
  fireEvent.click(within(row('電視')).getByText('修改'))
  expect(within(row('電視')).getByText(/不是螢幕吋數/)).toBeInTheDocument()
})

it('keeps what the client typed when someone else changed the item first', async () => {
  stubReply(409, { error: 'content_changed', message: '這一項剛被改過' })
  render(<ClientItemSizes token="t" items={[item(5, '床', { gaps: [], used: true })]} onUpdated={vi.fn()} />)
  fireEvent.click(within(row('床')).getByText('修改'))
  expect(screen.getByText(/改了會提醒設計師/)).toBeInTheDocument()
  expect(screen.queryByText('電壓（選填）')).toBeNull()
  fireEvent.change(screen.getByLabelText('寬'), { target: { value: '152' } })
  fireEvent.click(screen.getByRole('button', { name: '儲存' }))
  expect(await screen.findByText('這一項剛被改過')).toBeInTheDocument()
  expect(screen.getByLabelText('寬')).toHaveValue('152')
})

it('shows nothing when no size was asked for', () => {
  const { container } = render(<ClientItemSizes token="t" items={[{ ...item(1, '嵌燈'), sizeOnly: false, size: undefined }]} onUpdated={vi.fn()} />)
  expect(container).toBeEmptyDOMElement()
})
