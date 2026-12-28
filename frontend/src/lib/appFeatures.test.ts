import { describe, expect, it } from 'vitest'
import designerApp from '../DesignerApp.tsx?raw'
import { appFeatures, caseFeaturePath, caseFeatures, findCaseFeatures, findFeatures } from './appFeatures.ts'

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
    ['不在', '我不在的日子'],
    ['請假', '我不在的日子'],
    ['出國', '我不在的日子'],
    ['我不在的日子', '我不在的日子'],
    ['公告', '停工公告'],
    ['今年賺到哪了', '今年賺到哪了'],
    ['離場檢查', '離開前要看的地方'],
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

describe('案件裡的功能也找得到', () => {
  it.each([
    ['鄰居', '給鄰居的施工公告'],
    ['公告', '給鄰居的施工公告'],
    ['鄰居公告', '給鄰居的施工公告'],
    ['搬家前', '搬家前要辦的事'],
    ['收納', '收納夠不夠'],
    ['冷氣', '冷氣配置表'],
    ['室內門', '室內門表'],
    ['軟裝', '軟裝採購'],
    ['說明書', '設計定案說明書'],
  ])('「%s」最前面是%s', (query, name) => {
    expect(findCaseFeatures(query)[0]?.name).toBe(name)
  })

  it('從案件開', () => {
    expect(caseFeaturePath(7, caseFeatures[0])).toBe('/cases/7/notice')
    expect(caseFeaturePath(7, findCaseFeatures('搬家')[0])).toBe('/cases/7?tab=schedule#move-in')
  })
})

const leftOutOnPurpose: Record<string, string> = {
  '/cases/new': '首頁就有新增案件',
  '/cases/:caseId/edit': '在案件頁編輯',
  '/cases/:caseId/site-logs/:logId/edit': '從那一篇日誌打開',
  '/cases/:caseId/site-visit': '到場清單已經列在功能裡',
  '/cases/:caseId/drawings/:groupId': '從那張圖打開',
  '/cases/:caseId/drawings/:groupId/pins': '從那張圖打開',
  '/quotes/:quoteId': '報價單用內容搜尋',
  '/quotes/:quoteId/trial': '從那張報價單打開',
  '/proposals/:proposalId': '提案用內容搜尋',
  '/proposals/:proposalId/present': '從那份提案打開',
  '/construction-contracts/:contractId': '合約用內容搜尋',
  '/design-agreements/:agreementId': '委託單用內容搜尋',
  '/change-orders/:orderId': '變更單用內容搜尋',
  '/catalog/materials/new': '從材料庫新增',
  '/catalog/materials/:materialId': '材料用內容搜尋',
  '/catalog/inspiration/new': '從靈感圖庫新增',
  '/money/labor-receipts/:receiptId': '從勞務報酬單的清單打開',
  '/schedule/:visitId/stand-in': '從那一次進場打開',
  '/search': '就是這一頁',
}

describe('每個設計師頁面都找得到，或寫明為什麼不列', () => {
  const routes = [...designerApp.matchAll(/<Route path="([^"]+)"/g)].map(([, path]) => path)
  const opens = (route: string, path: string) => {
    const [parts, asked] = [route.split('/'), path.split(/[?#]/)[0].split('/')]
    return parts.every((part, index) => part === '*' || (part.endsWith('?') && asked[index] === undefined) || (part.startsWith(':') && asked[index] !== undefined) || part === asked[index]) && (parts.at(-1) === '*' || asked.length <= parts.length)
  }
  const listed = [...appFeatures.map(({ to }) => to), ...caseFeatures.map((feature) => caseFeaturePath(1, feature))]
  const routeOf = (path: string) => routes.filter((route) => opens(route, path)).sort((a, b) => a.split(':').length - b.split(':').length)[0]

  it('登記的頁面都有搜尋項目', () => {
    const found = new Set(listed.map(routeOf))
    expect(routes.length).toBeGreaterThan(80)
    expect(routes.filter((route) => !found.has(route) && !leftOutOnPurpose[route])).toEqual([])
  })

  it('不列的都還在，也沒有同時列在搜尋', () => {
    const found = new Set(listed.map(routeOf))
    expect(Object.keys(leftOutOnPurpose).filter((route) => !routes.includes(route) || found.has(route))).toEqual([])
  })

  it('搜尋項目都打得開', () => {
    expect(listed.filter((path) => !routeOf(path) && !/^\/(cases\/1)?\?/.test(path))).toEqual([])
  })
})
