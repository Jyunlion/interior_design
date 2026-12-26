import { describe, expect, it } from 'vitest'
import type { SiteVisit } from '../api/types.ts'
import { newQuickDraft } from './quickDrafts.ts'
import { dayWord, foldedOpen, openLines, readVisitLog, shownLines, stillUncovered, visitGroups, visitLog } from './siteVisit.ts'

const day = '2026-12-23'
const nothing: SiteVisit = { caseName: '林宅', day, crews: [], photos: [], spots: [], defects: [], issues: [], measures: [], items: [], todos: [] }
const pipes = { assignmentId: 1, trade: '水電', coveredBy: { trade: '木作', entersOn: '2026-12-24' }, items: [{ id: 11, name: '冷熱水管' }, { id: 12, name: '排水管' }] }
const plumber = { id: 1, trade: '水電', crewName: '阿明', entersOn: '2026-12-20', standards: ['水平一致', '左熱右冷'] }

const from = (visit: Partial<SiteVisit>, more: Partial<Parameters<typeof visitGroups>[0]> = {}) => ({ caseId: 7, visit: { ...nothing, ...visit }, ticks: {}, drafts: [], ...more })
const kinds = (sources: Parameters<typeof visitGroups>[0]) => visitGroups(sources).map(({ kind }) => kind)

describe('到場清單', () => {
  it('沒有來源就沒有清單', () => {
    expect(visitGroups(from({}))).toEqual([])
  })

  it('明天就蓋住的先拍，不急的排在要看的後面', () => {
    expect(kinds(from({ crews: [plumber], photos: [pipes] }))).toEqual(['shoot', 'look'])
    expect(kinds(from({ crews: [plumber], photos: [{ ...pipes, coveredBy: { trade: '木作', entersOn: '2026-12-26' } }] }))).toEqual(['look', 'shoot'])
    expect(visitGroups(from({ photos: [pipes] }))[0].sections[0].head).toBe('木作明天就蓋住水電')
  })

  it('同工種兩組師傅不重複列同一條標準', () => {
    const [look] = visitGroups(from({ crews: [plumber, { ...plumber, id: 2, crewName: '阿國' }] }))
    expect(look.sections.map(({ lines }) => lines.map(({ title }) => title))).toEqual([['水平一致', '左熱右冷'], ['照圖做了嗎，做到哪了']])
  })

  it('收起來的不算進還差幾件，但說得出還有幾項', () => {
    const groups = visitGroups(from({ crews: [{ ...plumber, standards: ['一', '二', '三', '四', '五'] }] }))
    expect(shownLines(groups[0].sections[0])).toHaveLength(3)
    expect([openLines(groups).length, foldedOpen(groups)]).toEqual([3, 2])
  })

  it('離線拍的算拍好了，別案的草稿不算', () => {
    const draft = (caseId: number) => ({ ...newQuickDraft('concealed', { id: caseId, name: '' }, day), value: { itemId: 11 } })
    expect(stillUncovered(from({ photos: [pipes] }, { drafts: [draft(7)] }))).toEqual({ names: ['排水管'], by: '木作明天' })
    expect(stillUncovered(from({ photos: [pipes] }, { drafts: [draft(8)] }))?.names).toEqual(['冷熱水管', '排水管'])
  })

  it('離線加的那一件排在待辦最前面', () => {
    const waiting = { ...newQuickDraft('todo', { id: 7, name: '林宅' }, day), value: { title: '問管委會' } }
    const todos = [1, 2, 3, 4, 5].map((id) => ({ id, title: `事 ${id}`, dueOn: '', done: false }))
    const [mine] = visitGroups(from({ todos }, { drafts: [waiting] }))
    expect(shownLines(mine.sections[0]).map(({ title }) => title)).toEqual(['問管委會', '事 1', '事 2'])
  })

  it('日誌只帶看過和拍過的，不帶人名、師傅問的和自己的待辦', () => {
    const visit = { crews: [plumber], photos: [{ ...pipes, items: [{ ...pipes.items[0], takenToday: true }, pipes.items[1]] }], issues: [{ id: 5, trade: '水電', crewName: '阿明', description: '要不要移', waiting: false }], todos: [{ id: 6, title: '催款', dueOn: day, done: true }] }
    const log = visitLog(from(visit, { ticks: { 'look:1:0': true, 'ask:5': true } }))
    expect(log).toEqual({ lines: ['看過水電：水平一致', '拍了水電封起來前的照片：冷熱水管'], leftOut: true })
    expect(readVisitLog({ siteVisit: log })).toEqual(log)
    expect(readVisitLog({ siteVisit: { lines: [1] } })).toBeNull()
  })

  it('近的日子用今天、明天、後天', () => {
    expect(['2026-12-22', day, '2026-12-24', '2026-12-25', '2026-12-26'].map((date) => dayWord(date, day))).toEqual(['今天', '今天', '明天', '後天', '12/26（六）'])
  })
})
