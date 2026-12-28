import { describe, expect, it } from 'vitest'
import { findFeatures } from './appFeatures.ts'

const names = (query: string) => findFeatures(query).map(({ name }) => name)

describe('用名字找功能', () => {
  it.each([
    ['作品集', '作品集'],
    ['靈感', '靈感圖庫'],
    ['工班行程', '工班行程'],
    ['停工', '停工公告'],
    ['樣品', '借來的樣品'],
    ['到場', '到場清單'],
    ['收尾', '今天收尾'],
    ['收工', '今天收尾'],
    ['停工公告 ', '停工公告'],
    ['新客', '洽談中的客人'],
    ['設計中', '設計中的案件'],
    ['LOGO', '工作室名稱、標誌與主色'],
    ['備份', '備份'],
    ['匯款帳號', '匯款帳號'],
    ['統編', '工作室聯絡方式'],
    ['有效天數', '報價預設'],
  ])('「%s」最前面是%s', (query, name) => {
    expect(names(query)[0]).toBe(name)
  })

  it('「匯款帳號」直接打開那一段', () => {
    expect(findFeatures('匯款帳號')[0].to).toBe('/studio/bank')
  })

  it('一個字、人名和現場的事不跳出功能，最多四個', () => {
    expect(names('工')).toEqual([])
    expect(names('王小姐')).toEqual([])
    expect(names('浴室 漏水')).toEqual([])
    expect(names('收支').length).toBeLessThanOrEqual(4)
  })
})
