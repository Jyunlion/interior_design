import { describe, expect, it } from 'vitest'
import type { SearchHit } from '../api/types.ts'
import { highlightParts, searchHitPath, searchHitStatus } from './search.ts'

const hit: SearchHit = { id: 7, caseId: 3, caseName: '王公館', archived: false, title: '', snippet: '', date: '', parentId: 12, version: 2, status: 'confirmed', amount: 0 }

describe('highlightParts', () => {
  it('marks every term case-insensitively, longest first', () => {
    expect(highlightParts('主臥浴室漏水，浴室 Leak', ['浴室', 'leak', '浴室漏水'])).toEqual([
      { text: '主臥', match: false },
      { text: '浴室漏水', match: true },
      { text: '，', match: false },
      { text: '浴室', match: true },
      { text: ' ', match: false },
      { text: 'Leak', match: true },
    ])
  })

  it('treats regex characters literally', () => {
    expect(highlightParts('完成 100% (a.b)', ['100%', '(a.b)'])).toEqual([
      { text: '完成 ', match: false },
      { text: '100%', match: true },
      { text: ' ', match: false },
      { text: '(a.b)', match: true },
    ])
    expect(highlightParts('', ['x'])).toEqual([])
    expect(highlightParts('abc', [])).toEqual([{ text: 'abc', match: false }])
  })
})

describe('searchHitPath', () => {
  it('opens the screen that shows each kind of record', () => {
    expect(searchHitPath('case', { ...hit, id: 3 })).toBe('/cases/3')
    expect(searchHitPath('site_log', hit)).toBe('/cases/3/site-logs/7/edit')
    expect(searchHitPath('change_order', hit)).toBe('/change-orders/7')
    expect(searchHitPath('todo', hit)).toBe('/cases/3')
    expect(searchHitPath('meeting', hit)).toBe('/cases/3?tab=meetings#meeting-7')
    expect(searchHitPath('agenda', { ...hit, id: 3 })).toBe('/cases/3/agenda')
    expect(searchHitPath('client_request', hit)).toBe('/cases/3?tab=changes')
    expect(searchHitPath('design_agreement', hit)).toBe('/design-agreements/7')
    expect(searchHitPath('proposal', hit)).toBe('/proposals/7')
    expect(searchHitPath('punch', hit)).toBe('/cases/3?tab=punch')
    expect(searchHitPath('repair', hit)).toBe('/cases/3?tab=punch')
    expect(searchHitPath('crew', hit)).toBe('/crews/7')
    expect(searchHitPath('quote_item', hit)).toBe('/quotes/12?case=3')
    expect(searchHitPath('selection', hit)).toBe('/cases/3?tab=selections#selection-7')
    expect(searchHitPath('expense', hit)).toBe('/cases/3?tab=expenses')
    expect(searchHitPath('deposit', hit)).toBe('/cases/3?tab=deposits')
    expect(searchHitPath('crew_request', hit)).toBe('/cases/3?tab=logs')
    expect(searchHitPath('appointment', hit)).toBe('/cases/3?tab=schedule')
    expect(searchHitPath('measurement', { ...hit, title: '主臥' })).toBe(`/cases/3/spaces/${encodeURIComponent('主臥')}`)
    expect(searchHitPath('need', hit)).toBe('/cases/3/needs?item=7')
    expect(searchHitPath('outlet', hit)).toBe('/cases/3/outlets?item=7')
    expect(searchHitPath('cabinet', hit)).toBe('/cases/3/cabinets?item=7')
    expect(searchHitPath('surface', hit)).toBe('/cases/3/surfaces?item=7')
  })
})

describe('searchHitStatus', () => {
  it('opens a site issue in the schedule tab and names its state', () => {
    expect(searchHitPath('crew_issue', hit)).toBe('/cases/3?tab=schedule#crew-issues')
    expect(searchHitStatus('crew_issue', { ...hit, status: 'open' })).toBe('待處理')
    expect(searchHitStatus('crew_issue', { ...hit, status: 'withdrawn' })).toBe('師傅已撤回')
  })

  it('describes the quote version and the selection state', () => {
    expect(searchHitStatus('quote_item', hit)).toBe('報價第 2 版・業主已確認')
    expect(searchHitStatus('quote_item', { ...hit, version: 3, status: 'draft' })).toBe('報價第 3 版・草稿')
    expect(searchHitStatus('selection', { ...hit, status: 'declined' })).toBe('業主沒選')
    expect(searchHitStatus('design_agreement', { ...hit, status: 'sent' })).toBe('等業主簽名')
    expect(searchHitStatus('site_log', hit)).toBe('')
    expect(searchHitStatus('need', { ...hit, status: 'skipped' })).toBe('這次不做')
    expect(searchHitStatus('need', { ...hit, title: '不要開放式廚房', status: 'planned' })).toBe('已避開')
    expect(searchHitStatus('need', { ...hit, title: '不要電視牆，放大餐桌', status: 'planned' })).toBe('已排進設計')
    expect(searchHitStatus('need', { ...hit, status: '' })).toBe('')
    expect(searchHitStatus('crew_request', { ...hit, status: 'handled' })).toBe('已處理')
    expect(searchHitStatus('appointment', { ...hit, status: 'ok' })).toBe('業主可以到')
    expect(searchHitStatus('appointment', { ...hit, status: '' })).toBe('')
    expect(searchHitStatus('deposit', { ...hit, status: 'held' })).toBe('未退')
  })
})
