import { describe, expect, it } from 'vitest'
import type { SiteVisit } from '../api/types.ts'
import { contentToSend } from './quickContent.ts'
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

  it('還沒開工的新客人先問第一次見面要問的、量現場，做過的打勾，不算進日誌沒帶的', () => {
    const fresh = visitGroups(from({ newCase: { measuredSpaces: 0, questionsLeft: 17, met: false } }))
    expect(fresh.map(({ kind, sections }) => [kind, ...sections.flatMap(({ lines }) => lines.map(({ title, done, action }) => [title, done, action]))])).toEqual([
      ['ask', ['第一次見面要問的', false, { kind: 'link', to: '/cases/7/first-meeting?from=visit', label: '問' }]],
      ['measure', ['丈量現場', false, { kind: 'link', to: '/cases/7/measurements', label: '量' }]],
    ])
    const after = from({ newCase: { measuredSpaces: 3, questionsLeft: 5, met: true }, measures: [{ space: '主臥', gaps: [{ of: 'window', side: 'height' }] }] })
    expect(openLines(visitGroups(after)).map(({ title }) => title)).toEqual(['主臥：窗高'])
    expect(visitLog(after).leftOut).toBe(false)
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
    expect(log).toEqual({ lines: ['今天到工地看了水電：水平一致。', '也拍了水電封起來前的照片：冷熱水管。'], leftOut: true })
    expect(readVisitLog({ siteVisit: log })).toEqual(log)
    expect(readVisitLog({ siteVisit: { lines: [1] } })).toBeNull()
  })

  it('請前面師傅回來改的寫出在等誰，說改好了的要到現場看', () => {
    const issue = { id: 5, trade: '木作', crewName: '老林', description: '出線盒歪了', waiting: false, answered: true, fixTrade: '水電' }
    const lines = (fixState: 'waiting' | 'reported') => visitGroups(from({ issues: [{ ...issue, fixState }] })).flatMap(({ sections }) => sections.flatMap((section) => section.lines.map(({ detail, done }) => [detail, done])))
    expect(lines('waiting')).toEqual([['木作 老林，等水電回來改', true]])
    expect(lines('reported')).toEqual([['木作 老林，水電說改好了，看過再確認', false]])
  })

  it('內建的拍照清單先問要不要用，用了才算進還差幾件，工作室自己的直接列', () => {
    const photoIdeas = [{ trade: '拆除', items: [{ name: '拆完現況' }, { name: '牆內管線' }] }]
    const [offered] = visitGroups(from({ photoIdeas }))
    expect(offered.sections[0]).toMatchObject({ lines: [], offer: { key: 'ideas:拆除', names: ['拆完現況', '牆內管線'] } })
    const titles = (sources: Parameters<typeof visitGroups>[0]) => openLines(visitGroups(sources)).map(({ title }) => title)
    expect(titles(from({ photoIdeas }))).toEqual([])
    expect(titles(from({ photoIdeas }, { ticks: { 'ideas:拆除': true } }))).toEqual(['拆完現況', '牆內管線'])
    expect(titles(from({ photoIdeas: [{ ...photoIdeas[0], chosen: true }] }))).toEqual(['拆完現況', '牆內管線'])
  })

  it('離線拍的清單照片算拍好了，也寫得進日誌', () => {
    const photoIdeas = [{ trade: '拆除', items: [{ name: '拆完現況' }, { name: '牆內管線' }] }]
    const shot = { ...newQuickDraft('concealed', { id: 7, name: '' }, day), value: { itemId: 0, trade: '拆除', name: '拆完現況' } }
    const sources = from({ photoIdeas }, { drafts: [shot] })
    expect(openLines(visitGroups(sources)).map(({ title }) => title)).toEqual(['牆內管線'])
    expect(visitLog(sources).lines).toEqual(['今天到工地拍了拆除的照片：拆完現況。'])
    expect(contentToSend({ ...shot, value: { ...shot.value, photoIds: [9] } })?.photoItem).toEqual({ itemId: 0, photoId: 9, trade: '拆除', name: '拆完現況' })
  })

  it('沒有清單的工種拍一張進度，日誌有照片就算拍了', () => {
    const lines = (takenToday: boolean) => visitGroups(from({ progress: { trades: ['清潔'], takenToday } }))[0].sections[0].lines
    expect(lines(false)).toMatchObject([{ title: '今天的進度', done: false, action: { to: '/cases/7/site-logs/new', label: '拍' } }])
    expect(lines(true)[0].done).toBe(true)
  })

  it('同角度只列到期的，說出為什麼', () => {
    const spots = [
      { id: 1, name: '客廳', lastTakenOn: '2026-12-20', due: true, newTrade: '木作' },
      { id: 2, name: '廚房', lastTakenOn: '2026-12-13', due: true },
      { id: 3, name: '主臥', lastTakenOn: '2026-12-22', due: false },
      { id: 4, name: '陽台', lastTakenOn: day, due: false },
    ]
    const [section] = visitGroups(from({ spots }))[0].sections
    expect(section.lines.map(({ title, detail }) => [title, detail])).toEqual([
      ['客廳', '上次拍 12/20（日），之後木作進場'],
      ['廚房', '上次拍 12/13（日），已經 10 天'],
      ['陽台', '拍好了'],
    ])
    expect(section.more?.to).toBe('/cases/7/spots/shoot')
    expect(visitGroups(from({ spots: [spots[2]] }))).toEqual([])
  })

  it('只列設計師看得出來的，一個工種最多 5 條；全是師傅要做的就問進度', () => {
    const titles = (standards: string[]) => visitGroups(from({ crews: [{ ...plumber, standards }] }))[0].sections[0].lines.map(({ title }) => title)
    expect(titles(['完成面先做保護', '尺寸有疑問先問設計師', '每天收工前清理'])).toEqual(['完成面先做保護'])
    expect(titles(['每天收工前清理'])).toEqual(['照圖做了嗎，做到哪了'])
    expect(titles(['一', '二', '三', '四', '五', '六'])).toHaveLength(5)
  })

  it('日誌唸起來是給業主看的話', () => {
    const crews = [{ ...plumber, trade: '拆除', standards: ['完成面先做保護', '管線位置'] }, { ...plumber, id: 2, trade: '木作', standards: [] }]
    expect(visitLog(from({ crews }, { ticks: { 'look:1:0': true, 'look:1:1': true, 'look:2': true } })).lines).toEqual(['今天到工地看了拆除：完成面保護、管線位置。', '也看了木作的進度。'])
  })

  it('近的日子用今天、明天、後天', () => {
    expect(['2026-12-22', day, '2026-12-24', '2026-12-25', '2026-12-26'].map((date) => dayWord(date, day))).toEqual(['今天', '今天', '明天', '後天', '12/26（六）'])
  })
})
