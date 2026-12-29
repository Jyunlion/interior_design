import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from '../api/client.ts'
import { materialsApi } from '../api/materials.ts'
import { spacesApi } from '../api/spaces.ts'
import type { CaseSpaces, Material, Proposal, SpaceSheet } from '../api/types.ts'
import MaterialBoardPage from './MaterialBoardPage.tsx'
import { designApi } from '../api/design.ts'
import { studioLogoApi } from '../api/studioLogo.ts'

const photo = (photoId: number, title = '', spec = '') => ({ id: photoId, photoId, title, spec, reaction: '' as const })

const bedroom: SpaceSheet = {
  name: '主臥', kind: 'room', names: ['主臥'], rooms: [], needs: [], surfaces: [], choices: [], cabinets: [], lights: [], doors: [], aircons: [], outlets: [], items: [], quoteLines: [], subtotal: 0, punches: [], spots: [], sitePhotos: [],
  boards: [{ proposalId: 5, title: '提案', option: '木質', decided: true, name: '主臥', description: '', colors: [{ name: '霧灰綠', hex: '#8d9d8f' }], items: [photo(1), photo(2, '胡桃木地板', '霧面'), photo(3, '亞麻窗簾', '米灰')] }],
}

const spaces: CaseSpaces = { caseName: '大安路 陳宅', clientName: '陳小姐', archived: false, quote: null, choices: [], spaces: [bedroom] }

const drawn: string[] = []
let failing = new Set<string>()
let asked: string[] = []
let slow: (() => void)[] | null = null

class FakePicture {
  onload: () => void = () => {}
  onerror: () => void = () => {}
  naturalWidth = 1200
  naturalHeight = 900
  private address = ''

  get src() {
    return this.address
  }

  set src(address: string) {
    this.address = address
    asked.push(address)
    const settle = () => (failing.has(address) ? this.onerror() : this.onload())
    if (slow && !address.endsWith('size=thumb')) {
      slow.push(settle)
    } else {
      queueMicrotask(settle)
    }
  }
}

function open(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/cases/:caseId/board" element={<MaterialBoardPage />} />
        <Route path="/catalog/materials/board" element={<MaterialBoardPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

const onBoard = () => within(screen.getByRole('list', { name: /^板上/ })).getAllByRole('button').map((button) => button.getAttribute('aria-label'))

beforeEach(() => {
  localStorage.clear()
  drawn.length = 0
  failing = new Set()
  asked = []
  slow = null
  vi.stubGlobal('Image', FakePicture)
  const pen = { canvas: { width: 0, height: 0 }, save: vi.fn(), restore: vi.fn(), fillRect: vi.fn(), drawImage: (picture: FakePicture) => drawn.push(picture.src), fillText: (text: string) => drawn.push(text), measureText: (text: string) => ({ width: text.length * 20 }) }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(pen as unknown as RenderingContext)
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done) => done(new Blob(['jpeg'], { type: 'image/jpeg' })))
  vi.spyOn(spacesApi, 'get').mockResolvedValue(spaces)
  vi.spyOn(api, 'getStudio').mockResolvedValue({ name: '光合室內設計' } as never)
  vi.spyOn(studioLogoApi, 'get').mockResolvedValue({ logo: null })
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  localStorage.clear()
})

describe('MaterialBoardPage', () => {
  it('draws one space and lists the same pieces in words', async () => {
    open('/cases/7/board?space=主臥')
    expect(await screen.findByRole('img', { name: '主臥，3 件、1 個顏色' })).toHaveAccessibleDescription(/胡桃木地板/)
    expect(onBoard()).toEqual(['主照：照片', '胡桃木地板，霧面', '亞麻窗簾，米灰'])
    await waitFor(() => expect(screen.getByRole('button', { name: '下載圖片' })).toBeEnabled())
    expect(drawn).toEqual(expect.arrayContaining(['/api/photos/1', '/api/photos/2?size=screen', '胡桃木地板', '霧灰綠', '主臥', '光合室內設計']))
    expect(drawn.join()).not.toContain('陳宅')
    expect(screen.getByRole('link', { name: '返回' })).toHaveAttribute('href', `/cases/7/spaces/${encodeURIComponent('主臥')}`)
  })

  it('changes the lead, leaves a piece out, puts it back and keeps it all for next time', async () => {
    const { unmount } = open('/cases/7/board?space=主臥')
    fireEvent.click(await screen.findByRole('button', { name: '亞麻窗簾，米灰' }))
    fireEvent.click(screen.getByRole('button', { name: '當主照' }))
    expect(onBoard()[0]).toBe('主照：亞麻窗簾，米灰')
    fireEvent.click(screen.getByRole('button', { name: '好了' }))
    fireEvent.click(screen.getByRole('button', { name: '胡桃木地板，霧面' }))
    fireEvent.click(screen.getByRole('button', { name: '不放' }))
    fireEvent.click(screen.getByRole('button', { name: '疊放' }))
    fireEvent.click(screen.getByRole('button', { name: '橫式' }))
    fireEvent.change(screen.getByLabelText('標題'), { target: { value: '帶去磁磚行' } })
    unmount()

    open('/cases/7/board?space=主臥')
    expect(await screen.findByRole('img', { name: '帶去磁磚行，2 件、1 個顏色' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '疊放' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: '橫式' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: '放進去：胡桃木地板，霧面' }))
    expect(onBoard()).toEqual(['主照：亞麻窗簾，米灰', '照片', '胡桃木地板，霧面'])
  })

  it('shares the picture as a file and asks for one more tap when the phone wants it', async () => {
    const share = vi.fn().mockRejectedValueOnce(new DOMException('', 'NotAllowedError')).mockResolvedValue(undefined)
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { share, canShare: () => true }))
    open('/cases/7/board?space=主臥')
    const button = await screen.findByRole('button', { name: '分享圖片' })
    await waitFor(() => expect(button).toBeEnabled())
    fireEvent.click(button)
    expect(await screen.findByText('圖片好了，再按一次分享')).toBeInTheDocument()
    fireEvent.click(button)
    await waitFor(() => expect(share).toHaveBeenCalledTimes(2))
    const [{ files }] = share.mock.calls[1] as [{ files: File[] }]
    expect(files[0]).toMatchObject({ name: '主臥.jpg', type: 'image/jpeg' })
    expect(HTMLCanvasElement.prototype.toBlob).toHaveBeenCalledTimes(1)
    await act(async () => {})
  })

  it('does not make a picture with a photo missing until it is read again', async () => {
    failing.add('/api/photos/2?size=screen')
    open('/cases/7/board?space=主臥')
    expect(await screen.findByText('1 張照片沒讀到')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '下載圖片' })).toBeDisabled()
    failing.clear()
    fireEvent.click(screen.getByRole('button', { name: '再試一次' }))
    await waitFor(() => expect(screen.getByRole('button', { name: '下載圖片' })).toBeEnabled())
    expect(screen.queryByText('1 張照片沒讀到')).not.toBeInTheDocument()
  })

  it('shows the small photos first, and gives out the picture only with the sharp ones', async () => {
    slow = []
    failing.add('/api/photos/3?size=thumb')
    open('/cases/7/board?space=主臥')
    await waitFor(() => expect(drawn).toEqual(expect.arrayContaining(['/api/photos/1?size=thumb', '/api/photos/2?size=thumb'])))
    await waitFor(() => expect(slow).toHaveLength(4))
    expect(asked).toEqual(['/api/photos/1?size=thumb', '/api/photos/2?size=thumb', '/api/photos/3?size=thumb', '/api/photos/1?size=screen', '/api/photos/2?size=screen', '/api/photos/3?size=screen', '/api/photos/1'])
    expect(screen.getByRole('button', { name: '下載圖片' })).toBeDisabled()
    drawn.length = 0
    act(() => slow?.forEach((settle) => settle()))
    await waitFor(() => expect(screen.getByRole('button', { name: '下載圖片' })).toBeEnabled())
    expect(drawn.filter((mark) => mark.startsWith('/api/')).slice(-3).sort()).toEqual(['/api/photos/1', '/api/photos/2?size=screen', '/api/photos/3?size=screen'])
  })

  it('switches between the schemes of a proposal', async () => {
    const option = (id: number, name: string, photoId: number) => ({ id, name, description: '', chosen: false, sections: [{ id, name: '客廳', description: '', colors: [], items: [photo(photoId)] }] })
    vi.spyOn(designApi, 'getProposal').mockResolvedValue({ id: 5, caseId: 7, groupId: 5, options: [option(1, '木質', 11), option(2, '石材', 12)] } as unknown as Proposal)
    open('/cases/7/board?proposal=5')
    expect(await screen.findByLabelText('標題')).toHaveValue('木質')
    fireEvent.click(within(screen.getByRole('group', { name: '哪個方案' })).getByRole('button', { name: '石材' }))
    await waitFor(() => expect(screen.getByLabelText('標題')).toHaveValue('石材'))
    expect(screen.getByRole('link', { name: '返回' })).toHaveAttribute('href', '/proposals/5')
  })

  it('makes a board from the material library', async () => {
    vi.spyOn(materialsApi, 'list').mockResolvedValue([{ id: 1, trade: '泥作', name: '窯變磚', spec: '霧綠', vendor: '大同', vendorContact: '', price: 1800, unit: '坪', note: '', photoIds: [9], leadDays: 0, createdAt: '', updatedAt: '' } satisfies Material])
    open('/catalog/materials/board')
    expect(await screen.findByRole('button', { name: '主照：窯變磚，霧綠' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '返回' })).toHaveAttribute('href', '/catalog/materials')
  })

  it('says what to add when there is nothing to put on it', async () => {
    vi.spyOn(spacesApi, 'get').mockResolvedValue({ ...spaces, spaces: [] })
    open('/cases/7/board')
    expect(await screen.findByText(/還沒有照片或配色/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '去選材加照片' })).toHaveAttribute('href', '/cases/7?tab=selections')
    expect(screen.queryByRole('button', { name: '下載圖片' })).not.toBeInTheDocument()
  })
})
