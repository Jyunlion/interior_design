import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ShareCrew, ShareView } from '../../api/types.ts'
import CrewView from './CrewView.tsx'

const base: ShareCrew = {
  trade: '水電',
  crewName: '阿明',
  startsOn: '2026-12-14',
  endsOn: '2026-12-16',
  note: '',
  siteRules: '',
  confirmedAt: '2026-12-10T02:00:00Z',
  confirmedBy: '阿明',
  doneAt: null,
  doneBy: '',
  doneNote: '',
  unfinished: [],
  photoIds: [],
  drawings: [],
  reschedule: null,
  neighbors: [],
  work: { hasConfirmedQuote: false, items: [] },
  pay: { agreed: 65000, claimed: 20000 },
}

function Harness() {
  const [crew, setCrew] = useState(base)
  return <CrewView token="abc" crew={crew} address="" onUpdated={(view) => view.kind === 'crew' && view.crew && setCrew(view.crew)} />
}

function stubDone(after: ShareCrew) {
  const view: ShareView = { kind: 'crew', case: { name: '林宅', address: '', clientName: '' }, crew: after }
  vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(view), { status: 200, headers: { 'Content-Type': 'application/json' } }))))
}

describe('CrewView finish and claim', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-15T02:00:00Z') })
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('prompts for the remaining amount after a full finish report', async () => {
    const after = { ...base, doneAt: '2026-12-16T08:00:00Z', doneBy: '阿明' }
    stubDone(after)
    render(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: '做完了，回報完工' }))
    fireEvent.click(screen.getByRole('button', { name: '送出完工回報' }))
    expect(await screen.findByText('要一起請款嗎？還可請 NT$ 45,000')).toBeInTheDocument()
  })

  it('starts the first day with 我到了 and keeps 回報完工 for the last day', async () => {
    const arriving = { ...base, startsOn: '2026-12-15' }
    stubDone({ ...arriving, arrivedAt: '2026-12-15T00:12:00Z' })
    const onUpdated = vi.fn()
    const page = (crew: ShareCrew) => <CrewView token="abc" crew={crew} address="" onUpdated={onUpdated} />
    const mainNames = () => [...document.querySelectorAll('.crew-share .button--primary')].map((button) => button.textContent)
    const { rerender } = render(page(arriving))
    expect(mainNames()).toEqual(['我到了'])
    expect(screen.getByRole('button', { name: '做完了，回報完工' })).toHaveClass('button--quiet')
    fireEvent.click(screen.getByRole('button', { name: '我到了' }))
    expect(await screen.findByText('✓ 已告訴設計師你到了')).toBeInTheDocument()
    expect(vi.mocked(fetch).mock.calls[0][0]).toBe('/api/share/abc/arrived')
    rerender(page({ ...arriving, arrivedAt: '2026-12-15T00:12:00Z' }))
    expect(screen.getByText('08:12 到工地')).toBeInTheDocument()
    expect(mainNames()).toEqual([])
    rerender(page({ ...arriving, endsOn: '2026-12-15', arrivedAt: '2026-12-15T00:12:00Z' }))
    expect(mainNames()).toEqual(['做完了，回報完工'])
  })

  it('moves to the result after reporting done, and not when the page opens', async () => {
    const scrolled = vi.fn()
    Element.prototype.scrollIntoView = scrolled
    stubDone({ ...base, doneAt: '2026-12-16T08:00:00Z', doneBy: '阿明' })
    const { container } = render(<Harness />)
    expect(scrolled).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: '做完了，回報完工' }))
    fireEvent.click(screen.getByRole('button', { name: '送出完工回報' }))
    await screen.findByText(/已於 .* 回報完工/)
    await waitFor(() => expect(scrolled).toHaveBeenCalledWith(expect.objectContaining({ block: 'start' })))
    expect(container.querySelector('.crew-share')).toHaveFocus()
  })

  it('says a change once, inside the rework request, without repeating what its note already lists', () => {
    const crew: ShareCrew = {
      ...base,
      doneAt: '2026-12-16T08:00:00Z',
      doneBy: '阿明',
      rework: { requestedAt: '2026-12-17T02:00:00Z', note: '完工後有修改，麻煩回來補做：\n・施工要求：新增「管線走天花」\n・設計師交代：「先斷電」', photoIds: [], doneAt: null, doneBy: '', doneNote: '' },
      contentUpdate: { seen: 'f', standards: { before: [], after: ['管線走天花', '拍照'] }, note: { before: '小心', after: '先斷電' } },
    }
    const { container } = render(<CrewView token="abc" crew={crew} address="" onUpdated={() => {}} />)
    const box = screen.getByRole('region', { name: '設計師請您補做' })
    expect(container.querySelector('.crew-changes')).toBeNull()
    expect([...box.querySelectorAll('li')].map((line) => line.textContent)).toEqual(['新增「拍照」'])
    expect(screen.queryByRole('button', { name: '知道改了哪裡' })).toBeNull()
  })

  it('does not prompt when items were left unfinished', async () => {
    const after = { ...base, doneAt: '2026-12-16T08:00:00Z', doneBy: '阿明', unfinished: [{ key: 'quote:1:0', name: '插座', changeOrderNumber: 0 }] } as ShareCrew
    stubDone(after)
    render(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: '做完了，回報完工' }))
    fireEvent.click(screen.getByRole('button', { name: '送出完工回報' }))
    await screen.findByText(/已於 .* 回報完工/)
    expect(screen.queryByText(/要一起請款嗎/)).toBeNull()
  })

  const primaries = () => [...document.querySelectorAll('.crew-share .button--primary')].map((button) => button.textContent?.replace(/\s/g, ' '))
  const finished: ShareCrew = { ...base, doneAt: '2026-12-15T01:00:00Z', doneBy: '阿明' }

  it('says who fills in the pay before a finished crew can claim, then makes 請款 the only primary button', () => {
    const page = (crew: ShareCrew) => <CrewView token="abc" crew={crew} address="" onUpdated={vi.fn()} />
    const { rerender } = render(page({ ...finished, pay: null, awaitsPay: true }))
    const waiting = screen.getByRole('region', { name: '請款進度' })
    expect(waiting).toHaveTextContent('等設計師確認完工、填工錢')
    expect(within(waiting).getAllByRole('listitem').map((step) => [step.textContent, step.getAttribute('aria-current')])).toEqual([['✓回報完工', null], ['2填工錢', 'step'], ['3請款', null]])
    expect(primaries()).toEqual([])
    expect(screen.queryByText('等設計師確認，現在不用做什麼')).toBeNull()

    rerender(page(finished))
    expect(screen.queryByRole('region', { name: '請款進度' })).toBeNull()
    expect(primaries()).toEqual(['請款，還可請 NT$ 45,000'])
    expect(screen.queryByRole('button', { name: '請款' })).toBeNull()
  })

  it('keeps 請款 in the bottom bar after the finish report while photos are missing, and opens one claim form', async () => {
    stubDone({ ...finished, photoItems: [{ id: 1, name: '水管', photoIds: [] }] })
    render(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: '做完了，回報完工' }))
    fireEvent.click(screen.getByRole('button', { name: '送出完工回報' }))
    expect(await screen.findByText(/要一起請款嗎/)).toBeInTheDocument()
    const bar = screen.getByRole('group', { name: '現場回報' })
    fireEvent.click(within(bar).getByRole('button', { name: '請款' }))
    expect(screen.queryByText(/要一起請款嗎/)).toBeNull()
    expect(screen.getAllByRole('form', { name: '回報請款' })).toHaveLength(1)
  })

  it('drops the claim button once everything is claimed or paid', () => {
    const claim = { id: 1, amount: 65000, description: '', claimant: '阿明', status: 'pending' as const, returnReason: '', createdAt: base.confirmedAt ?? '', resolvedAt: null, photoIds: [], resubmitted: false, resubmission: false }
    const page = (status: 'pending' | 'recorded' | 'paid') => <CrewView token="abc" crew={{ ...finished, doneConfirmedAt: finished.doneAt, pay: { agreed: 65000, claimed: 65000 }, claims: [{ ...claim, status }] }} address="" onUpdated={vi.fn()} />
    const { rerender } = render(page('pending'))
    expect(screen.getByText('請款已送出，等設計師核對')).toBeInTheDocument()
    expect(primaries()).toEqual([])
    rerender(page('recorded'))
    expect(screen.getByText('請款已核對，等設計師付款')).toBeInTheDocument()
    rerender(page('paid'))
    expect(screen.queryByText(/^請款已/)).toBeNull()
    expect(primaries()).toEqual([])
  })

  it('keeps the claim in reach after reopening, second to the photos that are still missing', () => {
    render(<CrewView token="abc" crew={{ ...base, doneAt: '2026-12-16T08:00:00Z', doneBy: '阿明', photoItems: [{ id: 1, name: '水管', photoIds: [] }] }} address="" onUpdated={vi.fn()} />)
    const claimNow = screen.getByRole('button', { name: /請款，還可請 NT\$\s45,000/ })
    expect(claimNow).toHaveClass('button--secondary')
    expect(claimNow.closest('details')).toBeNull()
    expect(claimNow.compareDocumentPosition(screen.getByText(/已於 .* 回報完工/)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(document.querySelectorAll('.crew-share .button--primary').length).toBeLessThanOrEqual(1)
  })

  it('tells what the date was until the crew confirms the new one', () => {
    const { rerender } = render(<CrewView token="abc" crew={{ ...base, confirmedAt: null, startsOn: '2026-12-22', endsOn: '2026-12-22', dateChange: { startsOn: '2026-12-28', endsOn: '2026-12-28' } }} address="" onUpdated={vi.fn()} />)
    const hero = screen.getByRole('region', { name: '進場資訊' })
    expect(hero.querySelector('del')).toHaveTextContent('原本 12/28')
    expect(hero.querySelector('ins')).toHaveTextContent('改成 12/22（二）')
    expect(within(hero).getByText('請重新確認')).toBeInTheDocument()
    rerender(<CrewView token="abc" crew={{ ...base, startsOn: '2026-12-22', endsOn: '2026-12-22' }} address="" onUpdated={vi.fn()} />)
    expect(screen.queryByText(/日期改了/)).toBeNull()
  })

  it('asks to confirm before reporting done ahead of the start date', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-13T02:00:00Z'))
    try {
      stubDone({ ...base, doneAt: '2026-12-13T08:00:00Z', doneBy: '阿明' })
      render(<Harness />)
      const early = screen.getByRole('button', { name: '回報完工' })
      expect(early).toHaveClass('button--secondary')
      const report = screen.getByRole('button', { name: '回報問題' })
      expect(report.closest('details')).toBeNull()
      expect(report.compareDocumentPosition(early) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      fireEvent.click(early)
      fireEvent.click(screen.getByRole('button', { name: '送出完工回報' }))
      expect(screen.getByText('還沒到進場日，確定要回報完工嗎？')).toBeInTheDocument()
      expect(vi.mocked(fetch)).not.toHaveBeenCalled()
      fireEvent.click(screen.getByRole('button', { name: '先不要' }))
      expect(screen.getByRole('button', { name: '送出完工回報' })).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: '送出完工回報' }))
      fireEvent.click(screen.getByRole('button', { name: '確定回報' }))
      expect(await screen.findByText(/已於 .* 回報完工/, {}, { timeout: 3000 })).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('warns about open punch items assigned to the crew', () => {
    stubDone({ ...base, doneAt: '2026-12-16T08:00:00Z', doneBy: '阿明' })
    const punch = { id: 1, location: '客廳', description: '油漆不均', photoIds: [], fixReport: null, createdAt: '' }
    function WithPunch() {
      return <CrewView token="abc" crew={{ ...base, punchItems: [punch, { ...punch, id: 2 }] } as ShareCrew} address="" onUpdated={() => undefined} />
    }
    render(<WithPunch />)
    fireEvent.click(screen.getByRole('button', { name: '做完了，回報完工' }))
    fireEvent.click(screen.getByRole('button', { name: '送出完工回報' }))
    expect(screen.getByText('還有 2 項缺失待改善，確定要回報完工嗎？')).toBeInTheDocument()
    expect(vi.mocked(fetch)).not.toHaveBeenCalled()
  })

  it('splits the hero dates so a date never breaks inside', () => {
    render(<Harness />)
    const hero = document.querySelector('.crew-hero__dates')
    expect([...hero!.querySelectorAll('.no-break')].map((node) => node.textContent)).toEqual(['12/14（一）', '12/16（三）'])
    expect(hero!.textContent).toBe('12/14（一）～12/16（三）')
  })

  it('puts the entry confirmation under the hero and keeps the pay agreement in sight after confirming', async () => {
    const pending: ShareCrew = { ...base, confirmedAt: null, confirmedBy: '' }
    const confirmed = { ...base }
    stubDone(confirmed)
    function Pending() {
      const [crew, setCrew] = useState(pending)
      return <CrewView token="abc" crew={crew} address="" onUpdated={(view) => view.kind === 'crew' && view.crew && setCrew(view.crew)} />
    }
    render(<Pending />)
    const confirm = screen.getByRole('button', { name: '可以進場，確認' })
    const payAck = screen.getByRole('button', { name: '工錢我同意' })
    expect(confirm.compareDocumentPosition(payAck) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    fireEvent.click(confirm)
    const finish = await screen.findByRole('button', { name: '做完了，回報完工' })
    const stillAsked = screen.getByRole('button', { name: '工錢我同意' })
    expect(stillAsked.closest('details')).toBeNull()
    expect(finish.compareDocumentPosition(stillAsked) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
  it('puts the finish button first, then the site rules and the designer note, then money and requests', () => {
    render(<CrewView token="abc" crew={{ ...base, pay: { agreed: 65000, claimed: 0, ack: { at: '2026-12-10T02:00:00Z', by: '阿明', amount: 65000 } }, note: '先關總水閥', siteRules: '電梯要鋪保護板' }} address="" onUpdated={vi.fn()} />)
    const note = screen.getByRole('region', { name: '注意事項' })
    const rules = screen.getByRole('region', { name: '工地須知' })
    const later = [
      screen.getByRole('region', { name: '議定工錢' }),
      screen.getByRole('region', { name: '叫料／要準備的東西' }),
      screen.getByRole('region', { name: '請款' }),
    ]
    expect(screen.getByRole('button', { name: '做完了，回報完工' }).compareDocumentPosition(rules) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(rules.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    for (const section of later) {
      expect(note.compareDocumentPosition(section) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    }
  })

  it('keeps the drawings of this trade unfolded after the site rules', () => {
    const drawing = { id: 9, caseId: 1, groupId: 9, title: '配電圖', category: 'drawing' as const, version: 2, contentType: 'image/png', size: 1, note: '', clientVisible: true, createdAt: '2026-12-09T02:00:00Z', latest: true, trades: ['水電'] }
    render(<CrewView token="abc" crew={{ ...base, siteRules: '電梯要鋪保護板', drawings: [drawing] }} address="" onUpdated={vi.fn()} />)
    const drawings = screen.getByRole('region', { name: '你要看的施工圖' })
    expect(drawings.closest('details')).toBeNull()
    expect(screen.getByRole('region', { name: '工地須知' }).compareDocumentPosition(drawings) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('says the designer was told beside the buttons after a site problem, also when the work is done', async () => {
    const finished: ShareCrew = { ...base, doneAt: '2026-12-16T08:00:00Z', doneBy: '阿明' }
    stubDone(finished)
    render(<CrewView token="abc" crew={finished} address="" onUpdated={vi.fn()} />)
    const bar = screen.getByRole('group', { name: '現場回報' })
    expect(within(bar).queryByRole('button', { name: /回報完工/ })).toBeNull()
    fireEvent.click(within(bar).getByRole('button', { name: '回報問題' }))
    fireEvent.click(screen.getByRole('button', { name: '漏水' }))
    fireEvent.click(screen.getByRole('button', { name: '送給設計師' }))
    expect(await screen.findByText(/已告訴設計師，回覆會寫在/)).toHaveAttribute('role', 'status')
    expect(screen.queryByRole('form', { name: '回報現場問題' })).toBeNull()
  })

  it('opens the claim form from the bar', () => {
    render(<CrewView token="abc" crew={base} address="" onUpdated={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: '請款' }))
    expect(screen.getByRole('form', { name: '回報請款' }).closest('details')).toHaveAttribute('open')
  })

  it('names the items that are not finished right above the send button', () => {
    const item = { name: '插座', space: '', unit: '處', quantityMilli: 1000, changeOrderNumber: 0, changeOrderTitle: '', changeOrderReason: '', approvedOn: '', brandModel: '', note: '' }
    render(<CrewView token="abc" crew={{ ...base, work: { hasConfirmedQuote: true, items: [{ ...item, key: 'a' }, { ...item, key: 'b', name: '配管' }] } }} address="" onUpdated={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: '做完了，回報完工' }))
    expect(screen.getByText('2 項都做完')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('checkbox', { name: '配管' }))
    expect(screen.getByText('1 項做完，1 項還沒做完')).toBeInTheDocument()
  })

  it('hides claims when no pay was agreed and nothing was claimed', () => {
    render(<CrewView token="abc" crew={{ ...base, pay: null, claims: [] }} address="" onUpdated={vi.fn()} />)
    expect(screen.queryByRole('button', { name: '回報請款' })).toBeNull()
    expect(document.querySelector('#crew-claims-title')).toBeNull()
  })
})
