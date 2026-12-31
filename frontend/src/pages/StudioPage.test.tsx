import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import GuardedRouter from '../components/GuardedRouter.tsx'
import UnsavedEdits from '../components/UnsavedEdits.tsx'
import type { MessageStyle } from '../api/types.ts'
import { rememberMessageStyle } from '../lib/keptStyle.ts'
import { toCrew } from '../lib/myWords.ts'
import { stubScreenWidth } from '../test/wideScreen.ts'
import StudioPage from './StudioPage.tsx'

const studio = {
  name: '木與光',
  phone: '',
  lineId: '',
  taxId: '',
  address: '',
  bankName: '',
  bankAccount: '',
  accountName: '',
  targetMarginPercent: 25,
}

function json(value: unknown) {
  return Promise.resolve(new Response(JSON.stringify(value), { status: 200, headers: { 'Content-Type': 'application/json' } }))
}

function stubApi(saved: unknown[], backupStatus: unknown = { lastExportAt: null, lastAutoBackupAt: null, due: false }, current: object = studio) {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/backup-status')) {
        return json(backupStatus)
      }
      if (url.includes('/calendar-feed')) {
        return json({ token: '' })
      }
      if (init?.method === 'PATCH') {
        saved.push(JSON.parse(String(init.body)))
        return json({ ...current, ...(JSON.parse(String(init.body)) as object) })
      }
      return json(url.endsWith('/studio') ? current : url.endsWith('/studio/logo') ? { logo: null } : url.endsWith('/studio/next-quote') ? nextQuote : url.endsWith('/studio-costs') ? { today: '2026-12-25', monthlyTotal: 35000, costs: [] } : [])
    }),
  )
}

function openStudio(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/studio/:part?" element={<StudioPage />} />
        <Route path="/quotes/4" element={<p>報價頁</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

const nextQuote = { terms: '1. 保固一年', from: { quoteId: 9, caseId: 3, caseName: '林宅', version: 2, status: 'sent' } }

const row = (name: RegExp) => screen.findByRole('link', { name })

describe('StudioPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView')
  })

  it('shows the saved confirmation in the bottom action bar so the save button does not hide it', async () => {
    const saved: unknown[] = []
    stubApi(saved)
    openStudio('/studio/brand')

    expect(await screen.findByDisplayValue('木與光')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))

    const bar = screen.getByRole('contentinfo')
    await waitFor(() => expect(within(bar).getByRole('status')).toHaveTextContent('已儲存'))
    expect(saved).toHaveLength(1)

    fireEvent.change(screen.getByLabelText('工作室名稱'), { target: { value: '木與光設計' } })
    expect(within(bar).getByRole('status')).toBeEmptyDOMElement()
  })

  it('previews the designer’s own words while typing, saves them and takes them back in one tap', async () => {
    const saved: { messageStyle: MessageStyle }[] = []
    stubApi(saved)
    openStudio('/studio/wording')

    const preview = await screen.findByRole('figure', { name: '傳出去的樣子' })
    expect(preview).toHaveTextContent('您好，「信義區王宅」施工進度與付款紀錄都在這裡：')
    expect(screen.queryByRole('button', { name: '全部回到預設口氣' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '哈囉王小姐' }))
    fireEvent.change(screen.getByLabelText('結尾或署名（選填）'), { target: { value: '木與光 小林 ' } })
    expect(preview).toHaveTextContent(/^哈囉王小姐，.*\/s\/example 木與光 小林/)

    fireEvent.click(screen.getByRole('button', { name: '傳報價' }))
    expect(screen.queryByLabelText('結尾或署名（選填）')).toBeNull()
    fireEvent.click(screen.getByRole('checkbox', { name: /另外寫/ }))
    expect(screen.getByLabelText('結尾或署名（選填）')).toHaveValue('木與光 小林 ')
    fireEvent.change(screen.getByLabelText('結尾或署名（選填）'), { target: { value: '訂金 5000 元' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    expect(await screen.findByText(/^還有一句要改：不要寫金額/)).toBeInTheDocument()
    expect(saved).toHaveLength(0)
    fireEvent.change(screen.getByRole('textbox', { name: /^結尾/ }), { target: { value: '慢慢看' } })
    expect(preview).toHaveTextContent(/NT\$ 860,000.*慢慢看/)

    fireEvent.click(screen.getByRole('button', { name: '給師傅' }))
    fireEvent.click(screen.getByRole('button', { name: '阿明大哥' }))
    expect(preview).toHaveTextContent('阿明大哥您好，')
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    await screen.findByText(/^已儲存/)
    expect(saved[0].messageStyle.client).toMatchObject({ hello: '哈囉', closing: '木與光 小林' })
    expect(saved[0].messageStyle.kinds.quote).toEqual({ own: true, opening: '', closing: '慢慢看' })
    expect(toCrew('阿德', '麻煩進場')).toBe('阿德大哥您好，麻煩進場')

    fireEvent.click(screen.getByRole('button', { name: '全部回到預設口氣' }))
    fireEvent.click(await screen.findByRole('button', { name: '復原「我的口氣」' }))
    await screen.findByText('已復原')
    expect(saved.map(({ messageStyle }) => messageStyle.crew.title)).toEqual(['大哥', '', '大哥'])
    rememberMessageStyle(null)
  })

  it('saves the invoice toggle, off by default', async () => {
    const saved: { issuesInvoices?: boolean }[] = []
    stubApi(saved)
    openStudio('/studio/quote')

    const toggle = await screen.findByRole('checkbox', { name: '我會開立發票' })
    expect(toggle).not.toBeChecked()
    fireEvent.click(toggle)
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    await screen.findByText(/已儲存/)
    expect(saved[0].issuesInvoices).toBe(true)
  })

  it('shows the wording the next quote starts with and which quote it comes from', async () => {
    stubApi([])
    openStudio('/studio/quote')

    const wording = within(await screen.findByRole('region', { name: '備註與條款' }))
    expect(await wording.findByText('1. 保固一年')).toBeInTheDocument()
    expect(wording.getByText(/照抄最近一份：林宅・第 2 版。這份已經傳出去/)).toBeInTheDocument()
    expect(wording.getByRole('link', { name: '看這份報價' })).toHaveAttribute('href', '/quotes/9?case=3')
  })

  it('saves how many days a sent quote stays valid, 30 by default', async () => {
    const saved: { quoteValidDays?: number }[] = []
    stubApi(saved)
    openStudio('/studio/quote')

    const days = await screen.findByRole('spinbutton', { name: '報價有效天數' })
    expect(days).toHaveValue(30)
    fireEvent.change(days, { target: { value: '5' } })
    fireEvent.submit(days.closest('form')!)
    expect(await screen.findByText('報價有效天數請填 7 到 90 之間的整數')).toBeInTheDocument()
    expect(saved).toHaveLength(0)

    fireEvent.change(days, { target: { value: '14' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    await screen.findByText(/已儲存/)
    expect(saved[0].quoteValidDays).toBe(14)
  })

  it('focuses a wrong tax ID and explains it right below the field', async () => {
    const saved: unknown[] = []
    stubApi(saved)
    const scroll = vi.fn()
    HTMLElement.prototype.scrollIntoView = scroll
    openStudio('/studio/contact')

    const taxId = await screen.findByRole('textbox', { name: /^統一編號/ })
    fireEvent.change(taxId, { target: { value: '123' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))

    const message = await screen.findByText('統一編號是 8 位數字')
    expect(taxId).toHaveAttribute('aria-describedby', message.id)
    expect(taxId).toHaveFocus()
    await vi.waitFor(() => expect(scroll).toHaveBeenCalledWith(expect.objectContaining({ block: 'center' })))
    expect(saved).toHaveLength(0)
  })

  it('says what each part holds now and marks what a client would miss', async () => {
    stubApi([], undefined, { ...studio, phone: '0912345678', bankName: '玉山 808', bankAccount: '0987-6500-12345', accountName: '林木', quoteValidDays: 14, issuesInvoices: true, color: '#27415e' })
    openStudio('/studio')

    expect(await row(/^匯款帳號玉山 808・末五碼 12345/)).toHaveAttribute('href', '/studio/bank')
    expect(await row(/^品牌木與光・靛藍/)).toBeInTheDocument()
    expect(await row(/^聯絡方式0912345678/)).toBeInTheDocument()
    expect(await row(/^報價預設備註與條款・有效 14 天・加 5% 營業稅・目標毛利 25%/)).toBeInTheDocument()
    expect(await row(/^工作室開銷平均每月 NT\$\s?35,000/)).toHaveAttribute('href', '/money/studio-costs')
    expect(screen.queryByText(/還沒填/)).toBeNull()
    for (const name of [/^各工種的施工要求/, /^封起來前要拍的照片/, /^待辦範本/, /^保養與使用須知/, /^停工公告/, /^訂閱行事曆/, /^備份/, /^登入的裝置/]) {
      expect(await row(name)).toBeInTheDocument()
    }
    expect(screen.getByRole('button', { name: '看範例案件' })).toBeInTheDocument()
  })

  it('lays the templates out in the order they are used on site and gives every row an icon', async () => {
    stubApi([])
    openStudio('/studio')
    await row(/^接手前要看的地方/)
    const templates = within(screen.getByRole('group', { name: '範本' })).getAllByRole('link')
    expect(templates.map((link) => [link.querySelector('.studio-steps__when')?.textContent, link.querySelector('.group__title')?.textContent, link.getAttribute('href')])).toEqual([
      ['進場前', '接手前要看的地方', '/studio/take-over-checks'],
      ['施工中', '各工種的施工要求', '/studio/work-standards'],
      ['封起來前', '封起來前要拍的照片', '/studio/photo-lists'],
      ['離開前', '離開前要看的地方', '/studio/leave-checks'],
      ['驗收後', '保養與使用須知', '/studio/care-guides'],
      ['隨時', '待辦範本', '/studio/todo-templates'],
    ])
    const drawings = [...document.querySelectorAll('.studio-parts__link')].map((link) => link.querySelector('svg')?.innerHTML)
    expect(drawings).toHaveLength(18)
    expect(new Set(drawings).size).toBe(18)
    expect(drawings).not.toContain(undefined)
  })

  it('sets aside what was never touched and keeps own content, and what could not be read, in place', async () => {
    stubApi([])
    const answer = vi.mocked(fetch).getMockImplementation()!
    vi.mocked(fetch).mockImplementation((input, init) => {
      const url = String(input)
      if (url.endsWith('/stop-notices')) {
        return Promise.reject(new Error('offline'))
      }
      return url.endsWith('/work-standards') ? json([{ trade: '木作', lines: ['先彈線'], example: false }]) : answer(input, init)
    })
    openStudio('/studio')
    const placesIn = (name: string) => within(screen.getByRole('region', { name })).getAllByRole('link').map((link) => link.getAttribute('href'))
    const fold = (await screen.findByText('還沒用到的 9 項')).closest('details')!
    expect(placesIn('範本')).toEqual(['/studio/work-standards'])
    expect(placesIn('行程')).toEqual(['/studio/stop-notices'])
    expect(fold).not.toHaveAttribute('open')
    expect(within(fold).getByRole('link', { name: /^待辦範本/ })).toHaveAttribute('href', '/studio/todo-templates')
  })

  it('holds back the groups that may move until it knows what is in use', async () => {
    stubApi([])
    const answer = vi.mocked(fetch).getMockImplementation()!
    let release: () => void = () => undefined
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    vi.mocked(fetch).mockImplementation((input, init) => (String(input).endsWith('/stop-notices') ? held.then(() => json([])) : answer(input, init)))
    openStudio('/studio')
    expect(await row(/^匯款帳號/)).toBeInTheDocument()
    expect(screen.getByText('載入中…')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: '資料與登入' })).toBeNull()
    release()
    expect(await screen.findByRole('region', { name: '資料與登入' })).toBeInTheDocument()
    expect(screen.queryByText('載入中…')).toBeNull()
  })

  it('marks missing contact and bank details in the list', async () => {
    stubApi([])
    openStudio('/studio')
    expect(await row(/^匯款帳號還沒填帳號/)).toBeInTheDocument()
    expect(await row(/^聯絡方式還沒填電話或 LINE/)).toBeInTheDocument()
  })

  it('saves only the fields of the opened part', async () => {
    const saved: unknown[] = []
    stubApi(saved)
    openStudio('/studio')
    fireEvent.click(await row(/^匯款帳號/))
    fireEvent.change(await screen.findByLabelText('帳號'), { target: { value: '0012345' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    await screen.findByText('已儲存，還沒填戶名。業主匯款時沒辦法核對收款人。')
    expect(saved).toEqual([{ bankName: '', bankAccount: '0012345', accountName: '' }])
    expect(screen.getByRole('textbox', { name: /^戶名/ })).toHaveAccessibleDescription('業主匯款時會核對戶名，建議填上。')
    fireEvent.change(screen.getByRole('textbox', { name: /^戶名/ }), { target: { value: '林木' } })
    expect(screen.queryByText('業主匯款時會核對戶名，建議填上。')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '儲存' }))
    expect(await screen.findByText('已儲存，請款通知會顯示這個帳號。')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('link', { name: '返回' }))
    expect(await row(/^匯款帳號末五碼 12345/)).toBeInTheDocument()
  })

  it('opens the first part still missing, goes on to the next one, then back to where the designer came from', async () => {
    const saved: unknown[] = []
    stubApi(saved)
    openStudio('/studio?return=%2Fquotes%2F4&need=payment')

    fireEvent.change(await screen.findByLabelText('電話'), { target: { value: '0912345678' } })
    expect(screen.getByRole('link', { name: '返回' })).toHaveAttribute('href', '/quotes/4')
    fireEvent.click(screen.getByRole('button', { name: '儲存，下一步：匯款帳號' }))
    fireEvent.change(await screen.findByLabelText('帳號'), { target: { value: '123456' } })
    fireEvent.click(screen.getByRole('button', { name: '儲存並回到剛才的頁面' }))
    expect(await screen.findByText('報價頁')).toBeInTheDocument()
    expect(saved).toEqual([expect.objectContaining({ phone: '0912345678' }), expect.objectContaining({ bankAccount: '123456' })])
  })

  it('asks before leaving a part with typing that is not saved', async () => {
    stubApi([])
    window.history.replaceState(null, '', '/studio/bank')
    render(
      <GuardedRouter>
        <UnsavedEdits page>
          <Routes>
            <Route path="/studio/:part?" element={<StudioPage />} />
          </Routes>
        </UnsavedEdits>
      </GuardedRouter>,
    )
    fireEvent.change(await screen.findByLabelText('帳號'), { target: { value: '99' } })
    fireEvent.click(screen.getByRole('link', { name: '返回' }))
    expect(await screen.findByRole('button', { name: '儲存後離開' })).toBeInTheDocument()
    expect(screen.getByLabelText('帳號')).toHaveValue('99')
  })

  it('shows the list beside the opened part on a wide screen', async () => {
    stubScreenWidth(1280)
    stubApi([])
    openStudio('/studio')
    expect(await screen.findByLabelText('工作室名稱')).toHaveValue('木與光')
    expect(await row(/^品牌/)).toHaveAttribute('aria-current', 'page')
    fireEvent.click(await row(/^匯款帳號/))
    expect(await screen.findByLabelText('戶名')).toBeInTheDocument()
    expect(await row(/^匯款帳號/)).toHaveAttribute('aria-current', 'page')
  })

  it('says a part does not exist instead of showing an empty page', () => {
    stubApi([])
    openStudio('/studio/unknown')
    expect(screen.getByText('找不到這個頁面')).toBeInTheDocument()
  })

  it('shows the latest automatic backup with a download link', async () => {
    stubApi([], { lastExportAt: '2026-11-20T02:30:00Z', lastAutoBackupAt: '2026-12-10T23:00:00Z', due: false })
    openStudio('/studio/backup')

    expect(await screen.findByText('最近自動備份：12/11 07:00')).toBeInTheDocument()
    expect(screen.getByText('上次下載：11/20 10:30')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '下載最近的自動備份' })).toHaveAttribute('href', '/api/backups/latest')
  })

  it('says there is no automatic backup yet', async () => {
    stubApi([])
    openStudio('/studio/backup')

    expect(await screen.findByText('還沒有自動備份')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: '下載最近的自動備份' })).toBeNull()
  })

  it('shows the last automatic backup failure and the warning', async () => {
    stubApi([], {
      lastExportAt: null,
      lastAutoBackupAt: '2026-12-08T23:00:00Z',
      due: false,
      autoBackupHealth: 'failing',
      autoBackupDaysWithoutSuccess: 3,
      lastAutoBackupFailure: { at: '2026-12-11T00:00:00Z', error: 'store auto backup: permission denied' },
    })
    openStudio('/studio/backup')

    expect(await screen.findByText('自動備份已經 3 天沒有成功，請檢查排程或先手動下載備份')).toBeInTheDocument()
    expect(screen.getByText('最近一次自動備份失敗：12/11 08:00，原因：store auto backup: permission denied')).toBeInTheDocument()
  })
  it('keeps the studio fields and save button hidden until the saved studio arrives so typing is not overwritten', async () => {
    let answerStudio: (() => void) | undefined
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input)
        if (url.endsWith('/api/studio')) {
          return new Promise<Response>((resolve) => {
            answerStudio = () => resolve(new Response(JSON.stringify(studio), { status: 200, headers: { 'Content-Type': 'application/json' } }))
          })
        }
        return json(url.endsWith('/studio/logo') ? { logo: null } : { lastExportAt: null, lastAutoBackupAt: null, due: false })
      }),
    )
    openStudio('/studio/brand')

    expect(screen.getByText('載入中…')).toBeInTheDocument()
    expect(screen.queryByLabelText('工作室名稱')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '儲存' })).not.toBeInTheDocument()

    await act(async () => answerStudio?.())
    expect(await screen.findByLabelText('工作室名稱')).toHaveValue('木與光')
    expect(screen.getByRole('button', { name: '儲存' })).toBeEnabled()
  })

  it('never offers to save blank studio details when loading them failed', async () => {
    const saved: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (init?.method === 'PATCH') {
          saved.push(init.body)
        }
        if (url.endsWith('/api/studio')) {
          return Promise.resolve(new Response(JSON.stringify({ error: 'down' }), { status: 500, headers: { 'Content-Type': 'application/json' } }))
        }
        return json(url.endsWith('/studio/logo') ? { logo: null } : { lastExportAt: null, lastAutoBackupAt: null, due: false })
      }),
    )
    openStudio('/studio/brand')

    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.queryByText('載入中…')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('工作室名稱')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '儲存' })).not.toBeInTheDocument()
    expect(saved).toHaveLength(0)
  })
})
