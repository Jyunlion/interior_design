import { describe, expect, it } from 'vitest'
import type { CrewNeighbor, ShareCrew, ShareCrewIssue } from '../api/types.ts'
import { crewHolds } from './crewHolds.ts'

const today = '2026-12-15'
const at = '2026-12-10T02:00:00Z'
const crew: ShareCrew = {
  trade: '磁磚', crewName: '阿土', startsOn: '2026-12-14', endsOn: '2026-12-18', note: '', siteRules: '', confirmedAt: at, confirmedBy: '阿土', doneAt: null, doneBy: '', doneNote: '',
  unfinished: [], photoIds: [], drawings: [], reschedule: null, neighbors: [], work: { hasConfirmedQuote: false, items: [] },
}
const issue: ShareCrewIssue = { id: 1, description: '浴室牆內漏水', waiting: true, reporter: '阿土', progress: 'waiting', reply: '', createdAt: at, photoIds: [] }
const previous: CrewNeighbor = { trade: '防水', startsOn: '2026-12-08', endsOn: '2026-12-12', status: 'rework', previous: true }

function lines(value: ShareCrew, drawingsShown = false): string[] {
  return crewHolds(value, today, drawingsShown).map((hold) => `${hold.what}：${hold.why}`)
}

const outlet = { id: 1, space: '廚房', kind: '雙插', quantity: 1, heightCm: 30, purpose: '電鍋', note: '' }

describe('outlet holds', () => {
  it('holds everything while the list is edited or unconfirmed, and single lines the client asked for', () => {
    expect(lines({ ...crew, outlets: { lines: [outlet], confirmedAt: null, revising: true } })).toEqual(['開關插座：設計師正在修改，先不要開槽配線'])
    expect(lines({ ...crew, outlets: { lines: [outlet], confirmedAt: null } })).toEqual(['開關插座：還在等業主確認，數量和高度可能會改'])
    expect(lines({ ...crew, outlets: { lines: [outlet, { ...outlet, kind: '業主想加', purpose: '中島' }], confirmedAt: at } })).toEqual(['廚房 中島：業主補充的還沒定案，等設計師通知'])
    expect(lines({ ...crew, outlets: { lines: [outlet], confirmedAt: at } })).toEqual([])
  })

  it('holds a finished crew only when the list changed after they finished', () => {
    const done = { ...crew, doneAt: at, outlets: { lines: [outlet], confirmedAt: null } }
    expect(lines(done)).toEqual([])
    expect(lines({ ...done, contentUpdate: { seen: 'v2', afterDone: true, outlets: { before: [], after: [outlet] } } })).toEqual(['開關插座：還在等業主確認，數量和高度可能會改'])
    expect(lines({ ...done, outlets: { ...done.outlets, revising: true } })).toEqual(['開關插座：設計師正在修改，先不要開槽配線'])
  })
})

describe('crewHolds', () => {
  it('gives one line per reason and keeps what each one says', () => {
    expect(
      lines({
        ...crew,
        coverHolds: [{ trade: '防水', names: ['防水層', '試水水位'] }],
        neighbors: [previous],
        drawingUpdates: [{ documentId: 3, title: '磁磚計畫', version: 2, updatedAt: at, contentType: 'image/png', changes: [], previous: null }],
        issues: [issue, { ...issue, id: 2, progress: 'client_pending' }, { ...issue, id: 3, progress: 'replied' }],
        selections: [
          { location: '主浴', item: '壁磚', photoIds: [], waiting: true },
          { location: '客浴', item: '壁磚', photoIds: [], waiting: true },
          { location: '客浴', item: '地磚', photoIds: [], waiting: false, priceUnsigned: true },
          { location: '廚房', item: '地磚', photoIds: [], waiting: false },
        ],
        materials: [
          { item: '填縫劑', note: '', expectedOn: '2026-12-20', arrivedOn: '', lateForCrew: true },
          { item: '黏著劑', note: '', expectedOn: '2026-12-12', arrivedOn: '2026-12-12', lateForCrew: false },
        ],
      }),
    ).toEqual([
      '先別蓋上去，等設計師通知：防水還沒拍照：防水層、試水水位',
      '前一個工種防水補做中，還沒完工：先 LINE 問設計師再做',
      '磁磚計畫：圖面更新了，舊圖不要再照著做',
      '「浴室牆內漏水」：停下來等設計師回覆',
      '「浴室牆內漏水」：變更單已經給業主，業主同意前先不要做這一項。',
      '主浴・壁磚、客浴・壁磚：還在等業主確認，先不要施作',
      '客浴・地磚：款式定了，價錢還沒簽，先等設計師通知',
      '填縫劑（預計 12/20（日）到貨）：料晚於您進場日，還沒到',
    ])
  })

  it('leaves the drawing line out when the drawing itself is the thing to do', () => {
    const updated = { ...crew, drawingUpdates: [{ documentId: 3, title: '磁磚計畫', version: 2, updatedAt: at, contentType: 'image/png', changes: [], previous: null }] }
    expect(lines(updated, true)).toEqual([])
  })

  it('holds outlets until the client confirms the list', () => {
    const outlets = { lines: [{ id: 1, space: '廚房', kind: '雙插', quantity: 1, heightCm: 110, purpose: '', note: '' }], confirmedAt: null, previous: null, seen: 'v1' }
    expect(lines({ ...crew, outlets })).toEqual(['開關插座：還在等業主確認，數量和高度可能會改'])
    expect(lines({ ...crew, outlets: { ...outlets, confirmedAt: at } })).toEqual([])
    expect(lines({ ...crew, outlets: { ...outlets, lines: [] } })).toEqual([])
  })

  it('warns about the previous trade from the day before entry', () => {
    expect(lines({ ...crew, startsOn: '2026-12-16', neighbors: [previous] })).toEqual(['前一個工種防水補做中，還沒完工：進場前先 LINE 問設計師'])
    expect(lines({ ...crew, startsOn: '2026-12-17', neighbors: [previous] })).toEqual([])
    expect(lines({ ...crew, neighbors: [{ ...previous, status: 'done' }] })).toEqual([])
  })

  it('stops holding once the work is reported done, unless rework is asked', () => {
    const held = { ...crew, doneAt: at, selections: [{ location: '主浴', item: '壁磚', photoIds: [], waiting: true }] }
    expect(lines(held)).toEqual([])
    expect(lines({ ...held, rework: { requestedAt: at, note: '補', photoIds: [], doneAt: null, doneBy: '', doneNote: '' } })).toHaveLength(1)
  })
})
