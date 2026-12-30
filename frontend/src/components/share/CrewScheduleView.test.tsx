import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CrewFinishedVisit, CrewScheduleShare, CrewScheduleVisit } from '../../api/types.ts'
import CrewScheduleView from './CrewScheduleView.tsx'

const lineHint = 'LINE 裡無法直接加入行事曆，請點右上角「⋯」選「以預設瀏覽器開啟」'

const visit: CrewScheduleVisit = {
  id: 7,
  trade: '泥作',
  caseName: '林宅',
  address: '台北市信義路 99 號',
  startsOn: '2026-11-28',
  endsOn: '2026-12-03',
  confirmed: false,
  rescheduling: false,
  crewToken: 'crewtok',
}

function respondWith(view: CrewScheduleShare, sent: unknown[]) {
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      sent.push({ url: String(input), body: JSON.parse(String(init?.body)) })
      return Promise.resolve(new Response(JSON.stringify(view), { status: 200, headers: { 'Content-Type': 'application/json' } }))
    }),
  )
}

describe('CrewScheduleView', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('reports today\'s workers on a day-labor visit with the crew name and no money', async () => {
    const sent: unknown[] = []
    const updated: CrewScheduleShare = { kind: 'crew_schedule', schedule: { crewName: '阿明', visits: [{ ...visit, confirmed: true, labor: { todayWorkers: 3, designerSet: false } }] } }
    respondWith(updated, sent)
    const onUpdated = vi.fn()
    render(<CrewScheduleView token="tok" schedule={{ crewName: '阿明', visits: [{ ...visit, labor: { todayWorkers: 0, designerSet: false } }] }} onUpdated={onUpdated} />)
    const card = screen.getByRole('listitem', { name: '林宅 泥作' })
    expect(within(card).queryByRole('button', { name: '確認會到' })).toBeNull()
    expect(within(card).queryByText(/NT\$/)).toBeNull()
    expect(within(card).getByText('會以「阿明」回報；更早的日子請打開進場連結。')).toBeInTheDocument()
    expect(within(card).getByRole('link', { name: '打開進場連結', hidden: true }).closest('details')).not.toHaveAttribute('open')
    fireEvent.click(within(card).getByRole('button', { name: '多一人' }))
    fireEvent.click(within(card).getByRole('button', { name: '多一人' }))
    fireEvent.click(within(card).getByRole('button', { name: '回報今天出工 3 人' }))
    await vi.waitFor(() => expect(onUpdated).toHaveBeenCalledWith(updated))
    expect(sent).toEqual([{ url: '/api/share/tok/visits/7/labor', body: { name: '阿明', workers: 3 } }])
  })

  it('keeps finished visits that still need the crew on top, says why in one line and folds the rest', () => {
    const finished: CrewFinishedVisit[] = [
      { id: 1, trade: '木作', caseName: '林宅', doneOn: '2026-12-10', crewToken: 'redo', needs: [{ kind: 'rework' }, { kind: 'punch', count: 2 }, { kind: 'content', sections: ['standards', 'drawings'] }, { kind: 'returned', count: 1 }, { kind: 'claim' }] },
      { id: 2, trade: '木作', caseName: '王宅', doneOn: '2026-12-09', crewToken: 'pay', needs: [{ kind: 'claim' }] },
      { id: 3, trade: '木作', caseName: '張宅', doneOn: '2026-12-08', crewToken: 'calm' },
    ]
    render(<CrewScheduleView token="tok" schedule={{ crewName: '阿木', visits: [{ ...visit, needs: [{ kind: 'content', sections: ['note'] }] }], finished }} onUpdated={() => {}} />)
    const urgent = within(screen.getByRole('region', { name: '做完了，還有事要處理' }))
    expect(urgent.getAllByRole('listitem')).toHaveLength(1)
    expect(urgent.getByText('設計師請您補做；2 項缺失要改善；設計師改了施工要求、圖面；1 筆請款被退回')).toBeInTheDocument()
    expect(urgent.getByRole('link', { name: '打開進場連結' })).toHaveAttribute('href', '/s/redo')
    for (const [title, path] of [['還可以請款', '/s/pay'], ['最近完工', '/s/calm']]) {
      const fold = screen.getByRole('region', { name: title })
      expect(fold.querySelector('details')).not.toHaveAttribute('open')
      expect(fold.querySelector('a')).toHaveAttribute('href', path)
    }
    expect(screen.getByText('設計師改了交代事項')).toBeInTheDocument()
  })

  it('asks first about visits whose last day has passed', () => {
    const past = { id: 5, trade: '泥作', caseName: '王宅', startsOn: '2026-12-01', endsOn: '2026-12-03', rescheduling: false, crewToken: 'late' }
    const unreported = [past, { ...past, id: 6, caseName: '張宅', rescheduling: true, crewToken: 'asked' }]
    render(<CrewScheduleView token="tok" schedule={{ crewName: '阿明', visits: [], unreported, finished: [{ id: 1, trade: '木作', caseName: '林宅', doneOn: '2026-12-10', crewToken: 'redo', needs: [{ kind: 'rework' }] }] }} onUpdated={() => {}} />)
    expect(screen.getAllByRole('heading', { level: 2 })[0]).toHaveTextContent('日期過了，做完了嗎？')
    const section = within(screen.getByRole('region', { name: '日期過了，做完了嗎？' }))
    expect(section.getByRole('link', { name: '回報完工，或說還要幾天' })).toHaveAttribute('href', '/s/late')
    const asked = within(section.getByRole('listitem', { name: '張宅 泥作' }))
    expect(asked.getByText('改期申請中')).toBeInTheDocument()
    expect(asked.getByRole('link', { name: '打開進場連結' })).toHaveAttribute('href', '/s/asked')
  })

  it('shows what was already reported today and what the designer set', () => {
    const { unmount } = render(<CrewScheduleView token="tok" schedule={{ crewName: '阿明', visits: [{ ...visit, labor: { todayWorkers: 2, designerSet: false } }] }} onUpdated={() => {}} />)
    expect(screen.getByText(/今天已回報/)).toHaveTextContent('今天已回報 2 人')
    expect(screen.getByRole('button', { name: '今天改成 2 人' })).toBeInTheDocument()
    unmount()
    render(<CrewScheduleView token="tok" schedule={{ crewName: '阿明', visits: [{ ...visit, labor: { todayWorkers: 4, designerSet: true } }] }} onUpdated={() => {}} />)
    expect(screen.getByText(/設計師已記今天出工/)).toHaveTextContent('設計師已記今天出工 4 人')
    expect(screen.queryByRole('button', { name: /今天/ })).toBeNull()
  })

  it('shows each case work hours and the off days on its visit only when set', () => {
    const offDays = [
      { date: '2026-12-25', reason: '行憲紀念日' },
      { date: '2026-12-27', reason: '週日' },
    ]
    const building = { ...visit, id: 8, caseName: '大樓案', workHours: '平日 08:30–17:30', offDays }
    render(<CrewScheduleView token="tok" schedule={{ crewName: '阿明', visits: [building, { ...visit, workHours: '', offDays: [] }] }} onUpdated={() => {}} />)
    const card = screen.getByRole('listitem', { name: '大樓案 泥作' })
    expect(card).toHaveTextContent('可施工時間：平日 08:30–17:30')
    expect(card).toHaveTextContent('不能施工：12/25（五）行憲紀念日、12/27（日）')
    const plain = screen.getByRole('listitem', { name: '林宅 泥作' })
    expect(plain).not.toHaveTextContent('可施工時間')
    expect(plain).not.toHaveTextContent('不能施工')
  })

  it('names the earlier date and asks to confirm again only where the crew can', () => {
    const moved = { ...visit, dateChange: { startsOn: '2026-12-01', endsOn: '2026-12-03' } }
    render(<CrewScheduleView token="tok" schedule={{ crewName: '阿明', visits: [moved, { ...moved, id: 8, caseName: '王宅', rescheduling: true }] }} onUpdated={() => {}} />)
    const mine = screen.getByRole('listitem', { name: '林宅 泥作' })
    expect(mine.querySelector('del')).toHaveTextContent('原本 12/1～12/3')
    expect(mine.querySelector('ins')).toHaveTextContent('改成 11/28（六）～12/3（四）')
    expect(within(mine).getByText('請重新確認')).toBeInTheDocument()
    expect(within(mine).getByRole('link', { name: '這天不行，申請改期 ›' })).toHaveAttribute('href', '/s/crewtok')
    const waiting = screen.getByRole('listitem', { name: '王宅 泥作' })
    expect(waiting.querySelector('del')).toHaveTextContent('原本 12/1～12/3')
    expect(within(waiting).queryByText('請重新確認')).toBeNull()
  })

  it('says so without striking anything out when the date went back', () => {
    render(<CrewScheduleView token="tok" schedule={{ crewName: '阿明', visits: [{ ...visit, dateChange: { startsOn: visit.startsOn, endsOn: visit.endsOn } }] }} onUpdated={() => {}} />)
    expect(screen.getByText('改回原本的日期')).toBeInTheDocument()
    expect(document.querySelector('del')).toBeNull()
  })

  it('starts with which case the crew is at on each of the next two weeks', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-01T02:00:00Z') })
    const later = { ...visit, id: 9, caseName: '王宅', trade: '防水', startsOn: '2026-12-10', endsOn: '2026-12-10', confirmed: true }
    render(<CrewScheduleView token="tok" schedule={{ crewName: '阿明', visits: [visit, later] }} onUpdated={() => {}} />)
    const tape = screen.getByRole('region', { name: '這兩週在哪一案' })
    expect(tape.compareDocumentPosition(screen.getByRole('listitem', { name: '林宅 泥作' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(within(tape).getAllByRole('link').map((lane) => [lane.textContent, lane.getAttribute('href')])).toEqual([
      ['林宅・還沒確認：泥作 11/28（六）～12/3（四），還沒確認', '#visit-7'],
      ['王宅：防水 12/10（四）', '#visit-9'],
    ])
    expect(document.getElementById('visit-9')).toHaveTextContent('防水・王宅')
    vi.useRealTimers()
  })

  it('keeps the confirm button on visits without a labor report', () => {
    render(<CrewScheduleView token="tok" schedule={{ crewName: '阿明', visits: [visit] }} onUpdated={() => {}} />)
    expect(screen.getByRole('button', { name: '確認會到' })).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: '今天出工' })).toBeNull()
  })

  it('keeps the calendar button and adds the open-in-browser hint inside LINE only', () => {
    const userAgent = vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone) Safari Line/14.19.0')
    const { unmount } = render(<CrewScheduleView token="tok" schedule={{ crewName: '阿明', visits: [] }} onUpdated={() => {}} />)
    expect(screen.getByRole('link', { name: '加到手機行事曆（自動更新）' }).getAttribute('href')).toMatch(/^webcal:/)
    expect(screen.getByText(lineHint)).toBeInTheDocument()
    unmount()

    userAgent.mockReturnValue('Mozilla/5.0 (iPhone) Version/18.1 Mobile/15E148 Safari/604.1')
    render(<CrewScheduleView token="tok" schedule={{ crewName: '阿明', visits: [] }} onUpdated={() => {}} />)
    expect(screen.getByRole('link', { name: '加到手機行事曆（自動更新）' })).toBeInTheDocument()
    expect(screen.queryByText(lineHint)).toBeNull()
  })

  it('lets the crew fill in their own accident insurance from the schedule link', async () => {
    const sent: unknown[] = []
    const updated: CrewScheduleShare = { kind: 'crew_schedule', schedule: { crewName: '阿明', visits: [], insurance: { expiresOn: '2027-06-30', note: '國泰產險' } } }
    respondWith(updated, sent)
    const onUpdated = vi.fn()
    render(<CrewScheduleView token="tok" schedule={{ crewName: '阿明', visits: [], insurance: { expiresOn: '', note: '' } }} onUpdated={onUpdated} />)
    const section = screen.getByRole('region', { name: '意外險' })
    expect(within(section).getByText(/不用身分證字號或生日/)).toBeInTheDocument()
    fireEvent.change(within(section).getByLabelText('意外險到期日'), { target: { value: '2027-06-30' } })
    fireEvent.change(within(section).getByLabelText('保險公司或保單號碼（選填）'), { target: { value: '國泰產險' } })
    fireEvent.click(within(section).getByRole('button', { name: '儲存意外險' }))
    await vi.waitFor(() => expect(onUpdated).toHaveBeenCalledWith(updated))
    expect(sent).toEqual([{ url: '/api/share/tok/insurance', body: { expiresOn: '2027-06-30', note: '國泰產險' } }])
    expect(await screen.findByText('已更新，謝謝')).toBeInTheDocument()
  })
})
