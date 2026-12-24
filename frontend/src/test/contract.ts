import type { ConstructionContract } from '../api/types.ts'

export const sampleContract: ConstructionContract = {
  id: 5, caseId: 1, version: 1, latestId: 5, status: 'draft', reviewDays: 7, payDays: 7, delayBasisPoints: 10, delayCapPercent: 10, clientAddress: '台北市大安區和平東路一段 1 號',
  clauses: [{ title: '工程範圍', body: '依附件的報價單施工。' }, { title: '付款', body: '在約定的天數內付款。' }],
  facts: {
    studio: { name: '木與光設計', taxId: '12345678', phone: '0912-345-678', address: '台北市信義區松仁路 1 號' },
    client: { name: '林小姐', taxId: '', phone: '0922-333-444', address: '' },
    siteAddress: '台北市大安區和平東路一段 1 號', quoteVersion: 2, quoteConfirmedAt: '2026-12-01T01:00:00Z', quoteTotal: 1000000, taxRate: 5, signedChanges: 0, total: 1000000,
    installments: [
      { name: '第一期', amount: 200000, after: 'quote_confirmed', trade: '', retentionMonths: 0, expectedOn: '2027-01-04' },
      { name: '木作進場', amount: 300000, after: 'trade_start', trade: '木作', retentionMonths: 0, expectedOn: '2027-02-10' },
      { name: '油漆完成', amount: 300000, after: 'trade_done', trade: '油漆', retentionMonths: 0, expectedOn: '2027-03-25' },
      { name: '尾款', amount: 200000, after: 'accepted', trade: '', retentionMonths: 0, expectedOn: '2027-04-05' },
    ],
    startOn: '2027-01-04', finishOn: '2027-04-05', offWeekdays: [0], workOnHolidays: false, workHours: '09:00-17:00', warrantyMonths: 12,
    attachments: [{ kind: 'quote', title: '報價單', version: 2, count: 0, at: '2026-12-01T01:00:00Z' }],
  },
  createdAt: '2026-12-20T01:00:00Z', updatedAt: '2026-12-20T01:00:00Z', sentAt: null, signableFrom: '', confirmedAt: null, confirmedBy: '', superseded: false, quoteOutdated: false,
}
