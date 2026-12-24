import { describe, expect, it } from 'vitest'
import { findFeatures } from './appFeatures.ts'

const names = (query: string) => findFeatures(query).map(({ name }) => name)

describe('用名字找功能', () => {
  it.each([
    ['作品集', '作品集'],
    ['靈感', '靈感圖庫'],
    ['工班行程', '工班行程'],
    ['停工', '停工公告'],
    ['停工公告 ', '停工公告'],
    ['新客', '洽談中的客人'],
    ['LOGO', '工作室資料'],
    ['備份', '工作室資料'],
  ])('「%s」最前面是%s', (query, name) => {
    expect(names(query)[0]).toBe(name)
  })

  it('一個字、人名和現場的事不跳出功能，最多四個', () => {
    expect(names('工')).toEqual([])
    expect(names('王小姐')).toEqual([])
    expect(names('浴室 漏水')).toEqual([])
    expect(names('收支').length).toBeLessThanOrEqual(4)
  })
})
