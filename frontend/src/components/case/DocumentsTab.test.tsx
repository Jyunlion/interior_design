import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Case, CaseDocument } from '../../api/types.ts'
import { drawing, serveDrawings } from '../../test/drawings.ts'
import { openRowMenu, pickFromRowMenu } from '../../test/rowMenu.ts'
import DocumentsTab from './DocumentsTab.tsx'

const caseData = { id: 7, name: '陳宅', clientName: '陳先生' } as Case
const waiting = (sentAt: string, shareToken = 'tok') => ({ requestedAt: sentAt, sentAt, confirmedAt: null, confirmedBy: '', signed: false, shareToken })
const signed = { requestedAt: '2026-12-01T02:00:00Z', confirmedAt: '2026-12-02T02:00:00Z', confirmedBy: '王先生', signed: true }
const picker = /^(選|重新選)檔案$/

function Place() {
  const { pathname, search } = useLocation()
  return <output data-testid="place">{pathname + search}</output>
}

function openCabinet({ anchor = '', onChanged = () => {} } = {}) {
  return render(
    <MemoryRouter initialEntries={['/cases/7?tab=documents']}>
      <DocumentsTab caseData={caseData} anchor={anchor} onChanged={onChanged} />
      <Place />
    </MemoryRouter>,
  )
}

const tiles = () => within(screen.getByRole('region', { name: '圖面' })).getAllByRole('link')

describe('DocumentsTab', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('lays the drawings out as pictures in a natural order, contracts below as a list', async () => {
    serveDrawings({
      documents: [
        drawing(1, '客廳 3D', { preview: 'a b' }),
        drawing(2, '插座配置圖'),
        drawing(3, '電視牆立面圖', { contentType: 'application/pdf', preview: '' }),
        drawing(4, '工程合約', { category: 'contract' }),
        drawing(5, '平面配置圖', { version: 2, approval: signed }),
        drawing(6, '平面配置圖', { groupId: 5, id: 6, latest: false }),
        drawing(7, '管委會規定', { category: 'other', clientVisible: false }),
      ],
    })
    const { container } = openCabinet()
    await screen.findByText('工程合約')
    expect(tiles().map((tile) => tile.textContent)).toEqual(['平面配置圖第 2 版定案', 'PDF電視牆立面圖第 1 版12/1', '插座配置圖第 1 版12/1', '客廳 3D第 1 版12/1'])
    expect(tiles()[0]).toHaveAttribute('href', '/cases/7/drawings/5')
    expect([...container.querySelectorAll('img')].at(-1)).toHaveAttribute('src', '/api/documents/1/file?size=thumb&v=a%20b')
    const files = screen.getByRole('region', { name: '合約與文件' })
    expect(within(files).getAllByRole('listitem').map((row) => row.querySelector('a')?.textContent)).toEqual(['工程合約', '管委會規定'])
    expect(within(files).getByText(/僅自己/)).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: '看哪一類圖面' })).not.toBeInTheDocument()
  })

  it('sorts into drawers with a filter only when there are many', async () => {
    serveDrawings({ documents: Array.from({ length: 9 }, (_, index) => drawing(index + 1, index < 5 ? `平面圖 ${index + 1}` : `立面圖 ${index + 1}`)) })
    openCabinet()
    const filter = await screen.findByRole('group', { name: '看哪一類圖面' })
    expect(within(screen.getByRole('region', { name: '平面' })).getAllByRole('link')).toHaveLength(5)
    fireEvent.click(within(filter).getByRole('button', { name: '立面' }))
    expect(screen.queryByRole('region', { name: '平面' })).not.toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: '立面' })).getAllByRole('link')).toHaveLength(4)
    expect(screen.getByTestId('place')).toHaveTextContent('/cases/7?tab=documents&sheets=elevation')
  })

  it('says once what is waiting and links to the drawing that has waited longest', async () => {
    const news = { groupId: 3, documentId: 3, title: '水電圖', version: 2, updatedAt: '2026-12-02T02:00:00Z', contentType: 'image/png', assignmentId: 5, trade: '水電', crewName: '阿明', startsOn: '2030-01-05', state: 'waiting' as const, changes: [] }
    serveDrawings({ documents: [drawing(1, '立面圖', { approval: waiting('2026-12-05T02:00:00Z') }), drawing(2, '平面圖', { approval: waiting('2026-12-01T02:00:00Z') }), drawing(3, '水電圖'), drawing(4, '合約', { category: 'contract', approval: waiting('2026-12-01T02:00:00Z') })], crewViews: { crews: [news] } })
    openCabinet()
    expect(await screen.findByRole('link', { name: '2 張等業主簽名' })).toHaveAttribute('href', '/cases/7/drawings/2')
    expect(screen.getByRole('link', { name: '1 份文件等業主簽名' })).toHaveAttribute('href', '/cases/7?tab=documents#document-4')
    expect(await screen.findByRole('link', { name: '1 張師傅還沒看' })).toHaveAttribute('href', '/cases/7/drawings/3')
    expect(tiles().map((tile) => tile.textContent)).toEqual(['平面圖第 1 版等業主簽名', '立面圖第 1 版等業主簽名', '水電圖第 1 版師傅還沒看'])
  })

  it('leads from the cabinet to a new version the client has not been asked to sign', async () => {
    const signed = { ...waiting('2026-12-01T02:00:00Z'), confirmedAt: '2026-12-02T02:00:00Z', confirmedBy: '林小姐' }
    serveDrawings({ documents: [drawing(2, '平面圖', { groupId: 1, version: 2 }), drawing(1, '平面圖', { groupId: 1, latest: false, approval: signed })] })
    openCabinet()
    expect(await screen.findByRole('link', { name: '1 張換了新版，還沒請業主簽' })).toHaveAttribute('href', '/cases/7/drawings/1')
    expect(tiles().map((tile) => tile.textContent)).toEqual(['平面圖第 2 版這版還沒請業主簽'])
  })

  it('takes an old link to a drawing on to its sheet, and one to a contract to its row', async () => {
    serveDrawings({ documents: [drawing(1, '平面圖'), drawing(4, '合約', { category: 'contract' })] })
    const { unmount } = openCabinet({ anchor: 'document-1' })
    await waitFor(() => expect(screen.getByTestId('place')).toHaveTextContent('/cases/7/drawings/1'))
    unmount()
    openCabinet({ anchor: 'document-4' })
    await screen.findByText('合約')
    expect(screen.getByTestId('place')).toHaveTextContent('/cases/7?tab=documents')
  })

  it('names one new upload after the picked file', async () => {
    serveDrawings({ documents: [] })
    openCabinet()
    expect(await screen.findByText(/還沒有圖面/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '上傳圖面或合約' }))
    fireEvent.change(screen.getByLabelText(picker), { target: { files: [new File(['x'], '平面配置圖.pdf', { type: 'application/pdf' })] } })
    await waitFor(() => expect(screen.getByLabelText('名稱')).toHaveValue('平面配置圖'))
    expect(screen.getByLabelText('業主可在進度連結看到')).toBeChecked()
  })

  it('asks which one it is when a new name is already taken', async () => {
    const sent = serveDrawings({ documents: [drawing(1, '天花板圖')], answer: () => drawing(1, '天花板圖') })
    openCabinet()
    await screen.findByText('天花板圖')
    fireEvent.click(screen.getByRole('button', { name: '上傳圖面或合約' }))
    fireEvent.change(screen.getByLabelText(picker), { target: { files: [new File(['x'], 'IMG_0412.png', { type: 'image/png' })] } })
    fireEvent.change(screen.getByLabelText('名稱'), { target: { value: '天花板圖' } })
    fireEvent.click(screen.getByRole('button', { name: '上傳' }))
    expect(await screen.findByText('已經有「天花板圖」，請先選存成新版還是新的一張')).toBeInTheDocument()
    expect(sent).toHaveLength(0)
    expect(screen.getByRole('button', { name: '新的一張' })).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(screen.getByRole('button', { name: '第 2 版' }))
    fireEvent.click(screen.getByRole('button', { name: '上傳' }))
    expect(await screen.findByText('✓ 已上傳')).toBeInTheDocument()
    expect((sent[0].body as FormData).get('groupId')).toBe('1')
  })

  it('uploads several files at once, a matching name as the next version of that drawing', async () => {
    const known = drawing(1, '水電配置圖', { trades: ['水電'], clientVisible: false })
    let failing = '主臥立面'
    const sent = serveDrawings({
      documents: [known],
      answer: ({ body }) => {
        const title = String((body as FormData).get('title'))
        return title === failing ? new Response(JSON.stringify({ error: 'invalid', message: '檔案太大' }), { status: 400 }) : drawing(title === '水電配置圖' ? 1 : 9, title)
      },
    })
    const onChanged = vi.fn()
    openCabinet({ onChanged })
    await screen.findByText('水電配置圖')
    fireEvent.click(screen.getByRole('button', { name: '上傳圖面或合約' }))
    const files = ['1141220_水電配置圖 v2.pdf', '主臥立面.jpg', '工程合約.pdf', '不要這張.jpg'].map((name) => new File(['x'], name, { type: 'image/jpeg' }))
    fireEvent.change(screen.getByLabelText(picker), { target: { files } })

    expect(screen.getByText('已經有「水電配置圖」，這個檔案是')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '第 2 版' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.change(screen.getByLabelText('水電配置圖這版改了什麼'), { target: { value: '插座右移' } })
    expect(screen.getByLabelText('類別：工程合約.pdf')).toHaveValue('contract')
    fireEvent.click(screen.getByRole('button', { name: '不傳：不要這張.jpg' }))
    expect(screen.getByRole('button', { name: '師傅要重看：水電 改：1141220_水電配置圖 v2.pdf' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '工種：沒標，都看得到 改：主臥立面.jpg' }))
    fireEvent.click(screen.getByRole('button', { name: '木作' }))
    fireEvent.click(screen.getByRole('button', { name: '上傳 3 個檔案' }))

    expect(await screen.findByText('1 個檔案沒有上傳：檔案太大')).toBeInTheDocument()
    const forms = sent.map(({ body }) => body as FormData)
    expect(forms.map((form) => [form.get('title'), form.get('category'), form.get('groupId'), form.get('note'), form.get('clientVisible')])).toEqual([
      ['水電配置圖', 'drawing', '1', '插座右移', 'false'],
      ['主臥立面', 'drawing', null, '', 'true'],
      ['工程合約', 'contract', null, '', 'true'],
    ])
    expect(forms[0].getAll('revisionTrades')).toEqual(['水電'])
    expect(forms[1].getAll('trades')).toEqual(['木作'])

    failing = ''
    fireEvent.click(screen.getByRole('button', { name: '上傳' }))
    expect(await screen.findByText('✓ 已上傳')).toBeInTheDocument()
    expect(sent).toHaveLength(4)
    expect((sent[3].body as FormData).get('title')).toBe('主臥立面')
    expect((sent[3].body as FormData).getAll('trades')).toEqual(['木作'])
    expect(onChanged).toHaveBeenCalled()
  })

  it('keeps every action of a contract in its menu', async () => {
    let documents: CaseDocument[] = [drawing(4, '合約', { category: 'contract', version: 2, contentType: 'application/pdf' }), drawing(3, '合約', { category: 'contract', groupId: 4, latest: false })]
    const server = {
      get documents() {
        return documents
      },
      answer: ({ path }: { path: string }) => {
        if (path === '/documents/4/approval') {
          documents = [{ ...documents[0], approval: { ...waiting(''), sentAt: undefined } }, documents[1]]
          return { token: 'tok' }
        }
        return undefined
      },
    }
    serveDrawings(server)
    openCabinet()
    expect(await screen.findByRole('link', { name: '合約' })).toHaveAttribute('href', '/api/documents/4/file')
    expect(within(openRowMenu()).getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['上傳新版本', '請業主確認這一版', '傳檔案連結', '舊版本（1）與刪除'])
    fireEvent.click(screen.getByRole('menuitem', { name: '舊版本（1）與刪除' }))
    expect(screen.getAllByRole('button', { name: /^刪除 .+ 第 \d+ 版$/ })).toHaveLength(2)
    pickFromRowMenu('請業主確認這一版')
    expect(await screen.findByRole('link', { name: 'LINE 傳確認連結' })).toHaveAttribute('href', expect.stringContaining('tok'))
  })
})
