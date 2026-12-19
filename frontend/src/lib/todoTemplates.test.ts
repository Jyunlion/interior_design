import { describe, expect, it } from 'vitest'
import { bulkResultMessage, openTitles, parseTodoTemplates, todoTemplateDrafts } from './todoTemplates.ts'

describe('todo templates', () => {
  it('turns templates into one item per line and back, skipping blank rows and lines', () => {
    const drafts = todoTemplateDrafts([{ name: '交屋前', forClient: true, items: ['安排搬家日期', '準備窗簾量尺'] }])
    expect(drafts).toEqual([{ name: '交屋前', forClient: true, text: '安排搬家日期\n準備窗簾量尺' }])
    expect(parseTodoTemplates([...drafts, { name: ' ', forClient: false, text: '\n' }, { name: ' 收尾 ', forClient: false, text: ' 細清 \n\n驗收\n細清' }])).toEqual({
      templates: [
        { name: '交屋前', forClient: true, items: ['安排搬家日期', '準備窗簾量尺'] },
        { name: '收尾', forClient: false, items: ['細清', '驗收'] },
      ],
    })
  })

  it('rejects incomplete, long or duplicated templates', () => {
    expect(parseTodoTemplates([{ name: '', forClient: false, text: 'a' }])).toEqual({ error: '待辦範本請填名稱' })
    expect(parseTodoTemplates([{ name: '收尾', forClient: false, text: ' ' }])).toEqual({ error: '「收尾」至少寫一項待辦' })
    expect(parseTodoTemplates([{ name: '收尾', forClient: false, text: Array.from({ length: 21 }, (_, i) => `項目${i}`).join('\n') }])).toEqual({ error: '「收尾」最多 20 項' })
    expect(parseTodoTemplates([{ name: '收尾', forClient: false, text: '字'.repeat(201) }])).toEqual({ error: '「收尾」每一項請在 200 字以內' })
    expect(parseTodoTemplates([{ name: '收尾', forClient: false, text: 'a' }, { name: '收尾', forClient: true, text: 'b' }])).toEqual({ error: '待辦範本「收尾」重複了' })
  })

  it('collects open titles and describes the bulk result', () => {
    expect(openTitles([{ title: ' 安排搬家日期 ', doneAt: null }, { title: '準備窗簾量尺', doneAt: '2026-12-01T00:00:00Z' }])).toEqual(new Set(['安排搬家日期']))
    expect(bulkResultMessage(3, 0)).toBe('已加入 3 項')
    expect(bulkResultMessage(3, 2)).toBe('已加入 3 項，2 項已有相同的未完成待辦，已略過')
    expect(bulkResultMessage(0, 2)).toBe('沒有新增待辦，2 項已有相同的未完成待辦，已略過')
  })
})
