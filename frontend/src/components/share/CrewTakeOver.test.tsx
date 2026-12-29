import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ShareCrew, ShareTakeOver, ShareView } from '../../api/types.ts'
import CrewView from './CrewView.tsx'

const takeOver: ShareTakeOver = { afterTrade: '木作', lines: ['板子接縫有留縫', '釘頭沒有凸出來', '轉角平直'], seen: 'abc123' }

const crew: ShareCrew = {
  trade: '油漆', crewName: '阿彩', startsOn: '2026-12-15', endsOn: '2026-12-18', note: '', siteRules: '', confirmedAt: '2026-12-10T02:00:00Z', confirmedBy: '阿彩', doneAt: null, doneBy: '', doneNote: '',
  unfinished: [], photoIds: [], drawings: [], reschedule: null, neighbors: [], work: { hasConfirmedQuote: false, items: [] }, takeOver,
}

const answered = (change: Partial<NonNullable<ShareTakeOver['answer']>> = {}): ShareCrew => ({ ...crew, takeOver: { ...takeOver, answer: { by: '阿彩', at: '2026-12-15T00:10:00Z', reported: false, withdrawn: false, ...change } } })

function show(shown: ShareCrew) {
  const onUpdated = vi.fn()
  render(<CrewView token="t" crew={shown} address="台北市" onUpdated={onUpdated} />)
  return onUpdated
}

function answerWith(reply: ShareCrew) {
  const sent: { url: string; body: unknown }[] = []
  const view: ShareView = { kind: 'crew', case: { name: '林宅', address: '', clientName: '' }, crew: reply }
  vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) => {
    sent.push({ url: String(url), body: JSON.parse(String(init?.body)) })
    return Promise.resolve(new Response(JSON.stringify(view), { status: 200, headers: { 'Content-Type': 'application/json' } }))
  }))
  return sent
}

describe('CrewTakeOver', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-15T01:00:00Z') })
    localStorage.clear()
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('is the one main action on the day of arrival and answers with one tap', async () => {
    const sent = answerWith(answered())
    const onUpdated = show(crew)
    const card = screen.getByRole('region', { name: '開工前先看一眼' })
    expect(within(card).getAllByRole('listitem').map((line) => line.textContent)).toEqual(takeOver.lines)
    expect(within(card).getByText('木作')).toBeInTheDocument()
    expect(document.querySelectorAll('.button--primary')).toHaveLength(1)
    expect(screen.getByRole('button', { name: '做完了，回報完工' })).toBeEnabled()
    fireEvent.click(screen.getByRole('button', { name: '我到了，都沒問題' }))
    await waitFor(() => expect(onUpdated).toHaveBeenCalled())
    expect(onUpdated.mock.calls[0][0].crew.takeOver.answer.reported).toBe(false)
    expect(await screen.findByText('✓ 已告訴設計師你到了，都沒問題')).toBeInTheDocument()
    expect(sent).toEqual([{ url: '/api/share/t/take-over', body: { name: '阿彩', description: '', waiting: false, photoIds: [], fine: true, seen: 'abc123' } }])
  })

  it('still asks for the arrival when the crew only came to look the day before', () => {
    show(answered({ at: '2026-12-14T08:00:00Z', reported: true }))
    expect(screen.getByRole('button', { name: '我到了' })).toHaveClass('button--primary')
  })

  it('reports a problem with words through the same link', async () => {
    const sent = answerWith(answered({ reported: true }))
    const onUpdated = show(crew)
    fireEvent.click(screen.getByRole('button', { name: '有問題，拍照回報' }))
    fireEvent.click(screen.getByRole('button', { name: '送給設計師' }))
    expect(sent).toEqual([])
    fireEvent.change(screen.getByLabelText('發生什麼事'), { target: { value: '轉角撞凹' } })
    fireEvent.click(screen.getByRole('button', { name: '送給設計師' }))
    await waitFor(() => expect(onUpdated).toHaveBeenCalled())
    expect(sent[0].body).toEqual({ name: '阿彩', description: '轉角撞凹', waiting: false, photoIds: [], fine: false, seen: 'abc123' })
  })

  it('gives the main action back to the work once answered, and a wrong tap can still be corrected', () => {
    show({ ...answered(), endsOn: '2026-12-15' })
    expect(document.querySelector('.crew-take-over__answer')).toHaveTextContent('✓ 08:10 阿彩看過木作做好的地方，都沒問題')
    expect(screen.queryByRole('button', { name: '我到了，都沒問題' })).toBeNull()
    expect(screen.getByRole('button', { name: '做完了，回報完工' })).toHaveClass('button--primary')
    fireEvent.click(screen.getByRole('button', { name: '按錯了，有問題' }))
    expect(screen.getByRole('form', { name: '回報現場問題' })).toBeInTheDocument()
  })

  it('says where the reply to a report shows up', () => {
    show(answered({ reported: true }))
    expect(document.querySelector('.crew-take-over__answer')).toHaveTextContent('有問題，已告訴設計師，回覆會出現在 「現場問題」')
    expect(screen.queryByRole('button', { name: '按錯了，有問題' })).toBeNull()
  })

  it('folds from the second day so the work comes first', () => {
    show({ ...crew, startsOn: '2026-12-14', endsOn: '2026-12-15' })
    expect(screen.getByText('還沒回覆')).toBeInTheDocument()
    expect(document.querySelector('.crew-take-over details')).not.toHaveAttribute('open')
    expect(screen.getByRole('button', { name: '做完了，回報完工' })).toHaveClass('button--primary')
  })

  it('can be looked at the day before, without a way to say it is fine from home', () => {
    show({ ...crew, startsOn: '2026-12-16' })
    const card = screen.getByRole('region', { name: '開工前先看一眼' })
    expect(within(card).getByText('明天')).toBeInTheDocument()
    expect(within(card).getAllByRole('listitem')).toHaveLength(3)
    expect(within(card).queryByRole('button', { name: '我到了，都沒問題', hidden: true })).toBeNull()
    expect(within(card).getByRole('button', { name: '先去看過，有問題拍照回報', hidden: true })).toBeInTheDocument()
  })

  it('no longer says there is a problem after the fix', () => {
    show(answered({ reported: true, outcome: 'fixed', fixTrade: '木作' }))
    const answer = document.querySelector('.crew-take-over__answer')
    expect(answer).toHaveTextContent('回報的地方木作改好了')
    expect(answer).not.toHaveTextContent('有問題')
  })

  it('waits behind confirming the visit and is absent when there is nothing to take over', () => {
    show({ ...crew, confirmedAt: null })
    expect(screen.getByRole('button', { name: '可以進場，確認' })).toHaveClass('button--primary')
    expect(screen.getByRole('button', { name: '我到了，都沒問題' })).toHaveClass('button--secondary')
  })

  it('shows nothing without a previous trade', () => {
    show({ ...crew, takeOver: undefined })
    expect(screen.queryByText('開工前先看一眼')).toBeNull()
  })
})
