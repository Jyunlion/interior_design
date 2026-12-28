import { describe, expect, it } from 'vitest'
import { bulkResultMessage } from './todoBulkResult.ts'
import { missingAnchorNotice, openTitles, parseTodoTemplates, todoTemplateDrafts } from './todoTemplates.ts'

const none = { anchor: '', daysBefore: 0 } as const

describe('todo templates', () => {
  it('turns templates into one item per line with offsets by title and back, skipping blank rows and lines', () => {
    const drafts = todoTemplateDrafts([
      {
        name: '交屋前',
        forClient: true,
        items: [
          { title: '安排搬家日期', anchor: 'finish', daysBefore: 14 },
          { title: '準備窗簾量尺', ...none },
        ],
      },
    ])
    expect(drafts).toEqual([{ name: '交屋前', forClient: true, text: '安排搬家日期\n準備窗簾量尺', offsets: { 安排搬家日期: { anchor: 'finish', daysBefore: 14 } } }])
    expect(
      parseTodoTemplates([
        ...drafts,
        { name: ' ', forClient: false, text: '\n', offsets: {} },
        { name: ' 收尾 ', forClient: false, text: ' 細清 \n\n驗收\n細清', offsets: { 驗收: { anchor: 'finish', daysBefore: 0 }, 已刪除: { anchor: 'start', daysBefore: 3 } } },
      ]),
    ).toEqual({
      templates: [
        {
          name: '交屋前',
          forClient: true,
          items: [
            { title: '安排搬家日期', anchor: 'finish', daysBefore: 14 },
            { title: '準備窗簾量尺', ...none },
          ],
        },
        {
          name: '收尾',
          forClient: false,
          items: [
            { title: '細清', ...none },
            { title: '驗收', anchor: 'finish', daysBefore: 0 },
          ],
        },
      ],
    })
  })

  it('rejects incomplete, long or duplicated templates and out-of-range offsets', () => {
    expect(parseTodoTemplates([{ name: '', forClient: false, text: 'a', offsets: {} }])).toEqual({ error: '待辦範本請填名稱' })
    expect(parseTodoTemplates([{ name: '收尾', forClient: false, text: ' ', offsets: {} }])).toEqual({ error: '「收尾」至少寫一項待辦' })
    expect(parseTodoTemplates([{ name: '收尾', forClient: false, text: Array.from({ length: 21 }, (_, i) => `項目${i}`).join('\n'), offsets: {} }])).toEqual({ error: '「收尾」最多 20 項' })
    expect(parseTodoTemplates([{ name: '收尾', forClient: false, text: '字'.repeat(201), offsets: {} }])).toEqual({ error: '「收尾」每一項請在 200 字以內' })
    expect(parseTodoTemplates([{ name: '收尾', forClient: false, text: 'a', offsets: {} }, { name: '收尾', forClient: true, text: 'b', offsets: {} }])).toEqual({ error: '待辦範本「收尾」重複了' })
    expect(parseTodoTemplates([{ name: '收尾', forClient: false, text: '驗收', offsets: { 驗收: { anchor: 'finish', daysBefore: 61 } } }])).toEqual({ error: '「驗收」的到期日請填 0 到 60 天' })
  })

  it('collects open titles and describes the bulk result', () => {
    expect(openTitles([{ title: ' 安排搬家日期 ', doneAt: null }, { title: '準備窗簾量尺', doneAt: '2026-12-01T00:00:00Z' }])).toEqual(new Set(['安排搬家日期']))
    expect(bulkResultMessage(3, 0)).toBe('已加入 3 項')
    expect(bulkResultMessage(3, 2)).toBe('已加入 3 項，2 項已有相同的未完成待辦，已略過')
    expect(bulkResultMessage(0, 2)).toBe('沒有新增待辦，2 項已有相同的未完成待辦，已略過')
  })
})

describe('missing anchor notice', () => {
  const items = [
    { anchor: 'start', daysBefore: 7 },
    { anchor: 'finish', daysBefore: 14 },
    { anchor: '', daysBefore: 0 },
  ] as const
  it('names only the dates the chosen template needs and the case lacks', () => {
    expect(missingAnchorNotice([...items], '2027-01-05', '2027-03-10')).toBe('')
    expect(missingAnchorNotice([...items], '', '2027-03-10')).toBe('案件還沒填預計開工日，「開工前」的項目先不帶到期日；到案件資料補上日期後再套用，或在下面填統一到期日。')
    expect(missingAnchorNotice([...items], '', '')).toBe('案件還沒填預計開工日和預計完工日，「開工前」「完工前」的項目先不帶到期日；到案件資料補上日期後再套用，或在下面填統一到期日。')
    expect(missingAnchorNotice([items[2]], '', '')).toBe('')
  })
})
