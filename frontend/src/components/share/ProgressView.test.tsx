import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { ShareMoneyLine, ShareView, SiteLog, WeeklyReport } from '../../api/types.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { renderInRouter as render } from '../../test/router.tsx'
import ProgressView from './ProgressView.tsx'
import { formatDay, addDays } from '../../lib/dateText.ts'

type Progress = NonNullable<ShareView['progress']>

const nothing = { lines: [], total: 0, paid: 0, remaining: 0 }
const masthead = { caseName: '林宅', address: '民生路 10 號', period: '預計工期 2026/12/1～2027/2/1', studioName: '小林設計' }

function log(id: number, logDate: string, photoIds: number[], concealedWork = false): SiteLog {
  return { id, caseId: 1, logDate, summary: `日誌 ${id}`, concealedWork, stopReason: '', photoIds, createdAt: '' } as SiteLog
}

function bill(name: string, amount: number, token: string): ShareMoneyLine {
  return { name, amount, status: 'requested', dueOn: '2099-01-05', token } as ShareMoneyLine
}

function progressOf(changes: Partial<Progress>, lines: ShareMoneyLine[] = []): Progress {
  return {
    siteLogs: [], changeOrders: [], payments: [], upcoming: [], schedule: [], selections: [], finishChanges: [], documents: [], designFees: [], repairs: [], requests: [], todos: [],
    canRepair: false, canRequest: false, warranty: null, summary: {},
    money: { contractReady: false, construction: { ...nothing, lines }, retentionHeld: 0, designFees: nothing, advances: nothing, paidTotal: 0, remainingTotal: 0 },
    ...changes,
  } as unknown as Progress
}

function show(changes: Partial<Progress>, lines: ShareMoneyLine[] = []) {
  return render(<ProgressView token="t" progress={progressOf(changes, lines)} masthead={masthead} onUpdated={() => undefined} />)
}

describe('ProgressView', () => {
  it('opens with the home to be, where things stand and what comes next', async () => {
    show({
      photo: { id: 5, source: 'scheme', label: '純白' },
      stage: { phase: 'working', current: [{ trade: '水電', startsOn: '2026-12-16', endsOn: '2026-12-18' }], next: [{ trade: '泥作', startsOn: '2026-12-19', endsOn: '2026-12-20' }] },
      siteLogs: [log(2, '2026-12-17', [21, 22]), log(1, '2026-12-16', [11], true)],
    })
    const top = within(screen.getByRole('banner'))
    expect(top.getByRole('heading', { level: 1, name: '林宅' })).toBeInTheDocument()
    expect(top.getByRole('region', { name: '工程階段' })).toHaveTextContent('目前：水電進行中（12/16–12/18）下一步：泥作 12/19 進場')
    const strip = within(screen.getByRole('list', { name: '最近的工地照片' }))
    expect(strip.getAllByRole('img').map((image) => image.getAttribute('src'))).toEqual(['/api/share/t/photos/21?size=thumb', '/api/share/t/photos/22?size=thumb'])
    fireEvent.click(top.getByRole('button', { name: '看大圖：您選的「純白」' }))
    const viewer = await screen.findByRole('dialog', { name: '看大圖' })
    expect(viewer).toHaveTextContent('1／4')
    fireEvent.click(within(viewer).getByRole('button', { name: '下一張' }))
    expect(viewer).toHaveTextContent('12/17（四）工地')
    fireEvent.click(within(viewer).getByRole('button', { name: '關閉大圖' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('keeps a plain header without a picture, or when it cannot be loaded', () => {
    const { container, unmount } = show({})
    expect(container.querySelector('.progress-hero--plain')).not.toBeNull()
    unmount()
    const broken = show({ photo: { id: 5, source: 'upload', label: '' } }).container
    fireEvent.error(broken.querySelector('.progress-hero__photo img')!)
    expect(broken.querySelector('.progress-hero--plain')).not.toBeNull()
    expect(screen.queryByRole('button', { name: /看大圖/ })).toBeNull()
  })

  it('keeps the news of a moved finish date under the cover, not on it', () => {
    const { container } = show({ shiftedOn: todayInTaipei() })
    const news = container.querySelector('.progress-hero__news')
    expect(news?.parentElement).toHaveClass('progress-hero--plain')
  })

  it('names the current design step and the next one', () => {
    const { container } = show({ designSteps: [{ name: '丈量', dueOn: '2099-01-01', done: true }, { name: '提案', dueOn: '2099-01-03', done: false }, { name: '施工圖', dueOn: '2099-01-09', done: false }] })
    expect(screen.getByRole('banner')).toHaveTextContent('目前：提案接著：施工圖，預計 1/9')
    expect(container.querySelector<HTMLElement>('.stage-tape .tape__fill')).toHaveStyle({ width: '0%' })
    expect(screen.queryByRole('heading', { name: '施工日誌' })).toBeNull()
  })

  it('says what to pay now once: in the list of what to do, or in the amount due when it is not all listed', () => {
    const urgent = [1, 2].map((id) => ({ kind: 'task' as const, id, title: `待辦 ${id}`, dueOn: '2020-01-01', overdue: true }))
    const payment = { kind: 'payment' as const, title: '工程款（木作）', amount: 90000, dueOn: '2099-01-05', overdue: false, token: 'p1' }
    const { unmount } = show({ todos: [...urgent, payment, { ...payment, kind: 'needs', token: 'n1', dueOn: '' }] }, [bill('木作', 90000, 'p1')])
    expect(screen.getByRole('heading', { name: '有 4 件想請您處理' })).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: /工程款（木作）/ }).find((link) => link.getAttribute('href') === '/s/p1')!.closest('details')).toBeNull()
    expect(screen.queryByRole('link', { name: /這次要付/ })).toBeNull()
    unmount()
    const listed = show({ todos: [{ ...payment, dueOn: '2020-01-05', overdue: true }] }, [bill('木作', 90000, 'p1')])
    expect(screen.queryByRole('link', { name: /這次要付/ })).toBeNull()
    listed.unmount()
    show({ todos: [payment] }, [bill('木作', 90000, 'p1'), bill('油漆', 10000, 'p2')])
    expect(screen.getByRole('link', { name: /這次要付\s*NT\$ 100,000\s*共 2 筆，最早 1\/5/ })).toHaveAttribute('href', '#money-card-title')
  })

  describe('after the acceptance', () => {
    const finished: Partial<Progress> = {
      acceptedAt: '2026-12-25T02:00:00Z',
      canRepair: true,
      warranty: { months: 12, startsOn: '2026-12-25', endsOn: '2027-12-25', daysLeft: 365, status: 'active', items: [] },
      stage: { phase: 'accepted', current: [], next: [] },
      todos: [
        { kind: 'handover', title: '交屋點交簽收', count: 2, overdue: false, token: 'h1' },
        { kind: 'settlement', title: '結算單 第 1 版', overdue: false, token: 's1' },
        { kind: 'feedback', title: '完工回饋', overdue: false },
      ],
      feedback: { submitted: false, rating: 0, comment: '', displayName: '', consentPhotos: false, consentQuote: false, submittedAt: null, editableUntil: null, editable: false },
      siteLogs: [log(1, '2026-12-16', [])],
    }

    it('is the page of a finished home: warranty, what is still open, then papers and history', () => {
      render(<ProgressView token="t" progress={progressOf(finished, [bill('尾款', 90000, 'p1')])} masthead={{ ...masthead, period: '已於 2026/12/25 驗收' }} onUpdated={() => undefined} />)
      const top = screen.getByRole('banner')
      expect(top).toHaveTextContent('完工了已於 2026/12/25 驗收保固到 2027/12/25')
      expect(within(top).queryByRole('region', { name: '工程階段' })).toBeNull()
      expect(screen.getAllByRole('heading', { level: 2 }).map(({ textContent }) => textContent)).toEqual(['保固卡', '有 2 件想請您處理', '款項', '完工回饋', '完工資料', '施工過程', '施工日誌'])
      const open = within(screen.getByRole('region', { name: '待您處理' }))
      expect(open.getAllByRole('listitem')).toHaveLength(2)
      expect(open.queryByRole('group')).toBeNull()
      expect(screen.getByRole('link', { name: /這次要付\s*NT\$ 90,000/ })).toHaveAttribute('href', '/s/p1')
    })

    it('leaves the site log out when nothing was ever logged', () => {
      show({ ...finished, siteLogs: [] })
      expect(screen.queryByText('尚無日誌。')).toBeNull()
      expect(screen.queryByRole('heading', { name: '施工日誌' })).toBeNull()
    })

    it('says nothing is asked when only the feedback is left', () => {
      show({ ...finished, todos: finished.todos!.slice(2) })
      expect(screen.queryByRole('region', { name: '待您處理' })).toBeNull()
      expect(screen.queryByText(/想請您/)).toBeNull()
    })
  })

  describe('the story of the week', () => {
    const story = (id: number, to: string, photoIds: number[], more = {}): WeeklyReport => ({
      id, weekNo: id, from: addDays(to, -6), to, words: `第 ${id} 週的話`, done: `做了 ${id}`, progress: '', coming: '', asks: `請選 ${id}`, photos: photoIds.map((photoId) => ({ photoId, takenOn: to })), sentAt: `${to}T04:00:00Z`, ...more,
    })
    const today = todayInTaipei()
    const lastWeek = addDays(today, -7)
    const weekly = [story(6, today, [21]), story(5, lastWeek, [11])]

    it('tells the newest week with its photos and asks, and does not repeat them below', async () => {
      show({ weekly, siteLogs: [log(2, today, [21, 22])] })
      const newest = screen.getByRole('region', { name: /第 6 週的話/ })
      expect(newest).toHaveTextContent('請選 6')
      expect(within(newest).getByRole('button', { name: `看大圖：${formatDay(today)}` }).querySelector('img')).toHaveAttribute('src', '/api/share/t/photos/21?size=screen')
      const strip = within(screen.getByRole('list', { name: '最近的工地照片' }))
      expect(strip.getAllByRole('img').map((image) => image.getAttribute('src'))).toEqual(['/api/share/t/photos/22?size=thumb'])
      fireEvent.click(within(newest).getByRole('button', { name: `看大圖：${formatDay(today)}` }))
      const viewer = await screen.findByRole('dialog', { name: '看大圖' })
      fireEvent.click(within(viewer).getByRole('button', { name: '關閉大圖' }))
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    })

    it('looks back on a past week without its old requests', () => {
      show({ weekly })
      const past = screen.getByRole('navigation', { name: '每一週的家' })
      fireEvent.click(within(past).getByRole('button', { name: /第 5 週/ }))
      const picked = screen.getByRole('region', { name: /第 5 週的話/ })
      expect(picked).toHaveTextContent('做了 5')
      expect(picked).not.toHaveTextContent('請選 5')
      expect(screen.queryByRole('region', { name: /第 6 週的話/ })).toBeNull()
    })

    it.each([
      ['after the handover', { weekly, acceptedAt: '2026-12-01T00:00:00Z' }],
      ['when the last one is old', { weekly: [story(4, addDays(today, -20), [11])] }],
    ])('keeps only the way to look back %s', (_, changes) => {
      show(changes as Partial<Progress>)
      expect(screen.queryByRole('region', { name: /週的話/ })).toBeNull()
      expect(screen.getByRole('navigation', { name: '每一週的家' })).toBeInTheDocument()
    })
  })
})
