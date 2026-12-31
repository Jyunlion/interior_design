import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { shareApi } from '../../api/share.ts'
import type { ShareView } from '../../api/types.ts'
import { SharedPageContext } from '../../lib/sharedPage.ts'
import { SignerNameContext } from '../../lib/signerName.ts'
import RepairSection from './RepairSection.tsx'

const rooms = ['主臥', '客浴', '廚房']

function renderForm(knownName = '', offered = rooms) {
  render(
    <SignerNameContext value={{ initial: knownName, remember: () => undefined }}>
      <RepairSection token="tok" rooms={offered} repairs={[]} canRepair reporting onReportingChange={() => undefined} onUpdated={() => undefined} />
    </SignerNameContext>,
  )
}

const tile = () => document.querySelector('.picture-tile--camera')

function write(text: string) {
  fireEvent.change(screen.getByLabelText('發生什麼狀況'), { target: { value: text } })
}

describe('repair form', () => {
  afterEach(() => vi.restoreAllMocks())

  it('starts with one large photo tile that offers the camera and the album, then the rooms, then the sentence', () => {
    renderForm()
    const input = screen.getByLabelText<HTMLInputElement>('拍照或選照片')
    expect(tile()).toContainElement(input)
    expect(input).toHaveAttribute('multiple')
    expect(input).not.toHaveAttribute('capture')
    const room = screen.getByRole('button', { name: '主臥' })
    expect(input.compareDocumentPosition(room)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    expect(room.compareDocumentPosition(screen.getByLabelText('發生什麼狀況'))).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    expect(screen.getAllByRole('button', { name: /主臥|客浴|廚房|其他/ })).toHaveLength(4)
  })

  it('offers the usual rooms when the case names fewer than three', () => {
    renderForm('', ['和室'])
    expect(screen.getByRole('button', { name: '和室' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '客廳' })).toBeInTheDocument()
  })

  it('sends without a photo, in the room that was tapped or typed', async () => {
    const report = vi.spyOn(shareApi, 'reportRepair').mockResolvedValue({} as ShareView)
    renderForm('王先生')
    fireEvent.click(screen.getByRole('button', { name: '其他哪個空間' }))
    fireEvent.change(screen.getByLabelText('哪個空間'), { target: { value: ' 後陽台 ' } })
    write('排水孔堵住')
    fireEvent.click(screen.getByRole('button', { name: '送出報修' }))
    await waitFor(() => expect(report).toHaveBeenCalledWith('tok', { location: '後陽台', description: '排水孔堵住', name: '王先生', photoIds: [] }, expect.any(String)))
  })

  it('sends a photo and a room without a word', async () => {
    vi.spyOn(shareApi, 'uploadSharePhoto').mockResolvedValue({ id: 9 } as never)
    const report = vi.spyOn(shareApi, 'reportRepair').mockResolvedValue({} as ShareView)
    renderForm('王先生')
    const send = () => screen.getByRole('button', { name: '送出報修' })
    fireEvent.change(screen.getByLabelText('拍照或選照片'), { target: { files: [new File(['x'], 'leak.jpg', { type: 'image/jpeg' })] } })
    await waitFor(() => expect(send()).toBeEnabled())
    expect(await screen.findByAltText('報修照片')).toBeInTheDocument()
    fireEvent.click(send())
    expect(screen.getByLabelText('發生什麼狀況')).toHaveAccessibleDescription('請選哪個空間，或寫一句發生什麼狀況')
    expect(report).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: '廚房' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByLabelText('發生什麼狀況（選填）')).toHaveValue('')
    expect(send()).toHaveClass('button--primary')
    fireEvent.click(send())
    await waitFor(() => expect(report).toHaveBeenCalledWith('tok', { location: '廚房', description: '', name: '王先生', photoIds: [9] }, expect.any(String)))
  })

  it('shrinks the tile to a small button after the first photo and stops at five', async () => {
    let next = 0
    vi.spyOn(shareApi, 'uploadSharePhoto').mockImplementation(() => Promise.resolve({ id: ++next }) as never)
    const report = vi.spyOn(shareApi, 'reportRepair').mockResolvedValue({} as ShareView)
    renderForm('王先生')
    const choose = (label: RegExp, count: number) =>
      fireEvent.change(screen.getByLabelText(label), { target: { files: Array.from({ length: count }, (_, index) => new File(['x'], `${next}-${index}.jpg`, { type: 'image/jpeg' })) } })
    choose(/拍照或選照片/, 1)
    await waitFor(() => expect(screen.getAllByAltText('報修照片')).toHaveLength(1))
    expect(tile()).toBeNull()
    choose(/再加照片/, 6)
    await waitFor(() => expect(screen.getByRole('button', { name: '送出報修' })).toBeEnabled())
    expect(screen.getAllByAltText('報修照片')).toHaveLength(5)
    expect(screen.queryByLabelText(/再加照片/)).not.toBeInTheDocument()
    write('漏水')
    fireEvent.click(screen.getByRole('button', { name: '送出報修' }))
    await waitFor(() => expect(report).toHaveBeenCalled())
    expect(report.mock.calls[0][1].photoIds).toHaveLength(5)
  })

  it('keeps a known name on one line until the person says it is someone else', () => {
    renderForm('王先生')
    expect(screen.queryByLabelText('您的姓名')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '不是我，改名' }))
    expect(screen.getByLabelText('您的姓名')).toHaveValue('王先生')
  })

  it('says what is missing beside the field', () => {
    renderForm()
    fireEvent.click(screen.getByRole('button', { name: '送出報修' }))
    expect(screen.getByLabelText('發生什麼狀況')).toHaveAccessibleDescription('請寫一句發生什麼狀況，或拍照再選空間')
    write('漏水')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '送出報修' }))
    expect(screen.getByRole('alert')).toHaveTextContent('請輸入您的姓名')
    expect(screen.getByLabelText('您的姓名')).toHaveFocus()
  })

  it('sends the same key again after a lost answer, and shows what arrived once a changed resend is refused and closed', async () => {
    const refusal = '剛才那次其實已經送出了，這次改的內容沒有存。請按「取消」，看已送出的內容'
    const keys: (string | null)[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        keys.push(new Headers(init?.headers).get('Idempotency-Key'))
        return keys.length === 1 ? Promise.reject(new TypeError('Failed to fetch')) : Promise.resolve(new Response(JSON.stringify({ error: 'already_sent', message: refusal }), { status: 409, headers: { 'Content-Type': 'application/json' } }))
      }),
    )
    const refresh = vi.fn().mockResolvedValue(true)
    const page = (reporting: boolean) => (
      <SharedPageContext value={{ changed: 0, refresh }}>
        <SignerNameContext value={{ initial: '王先生', remember: () => undefined }}>
          <RepairSection token="tok" rooms={rooms} repairs={[]} canRepair reporting={reporting} onReportingChange={() => undefined} onUpdated={() => undefined} />
        </SignerNameContext>
      </SharedPageContext>
    )
    const { rerender } = render(page(true))
    const send = () => screen.getByRole('button', { name: '送出報修' })
    write('漏水')
    fireEvent.click(send())
    await waitFor(() => expect(keys).toHaveLength(1))
    await waitFor(() => expect(send()).toBeEnabled())
    write('漏水，愈來愈大')
    fireEvent.click(send())

    expect(await screen.findByText(refusal)).toBeInTheDocument()
    expect(keys[0]).toMatch(/^.{16,64}$/)
    expect(keys[1]).toBe(keys[0])
    expect(refresh).not.toHaveBeenCalled()
    rerender(page(false))
    expect(refresh).toHaveBeenCalledTimes(1)
    vi.unstubAllGlobals()
  })
})
