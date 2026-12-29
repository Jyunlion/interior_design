import { describe, expect, it } from 'vitest'
import { askedFormPart, datesNow, invoiceNow, permitNow, siteNow } from './caseFormParts.ts'
import { caseFormPath } from './casePlaces.ts'

describe('case form parts', () => {
  it('says what each folded part holds now', () => {
    expect([datesNow({ startOn: '', finishOn: '' }), datesNow({ startOn: '2026-11-20', finishOn: '2027-01-28' }), datesNow({ startOn: '', finishOn: '2027-01-28' })]).toEqual(['還沒填', '2026/11/20 開工・2027/1/28 完工', '2027/1/28 完工'])
    expect([permitNow({ needsPermit: false, permitStage: '' }), permitNow({ needsPermit: true, permitStage: '' }), permitNow({ needsPermit: true, permitStage: 'reviewing' })]).toEqual(['不需要', '尚未送審', '審查中'])
    expect(siteNow({ offWeekdays: [0, 6], workHours: '09:00–17:00', siteRules: '走貨梯' })).toBe('週日、六不施工・09:00–17:00')
    expect(siteNow({ offWeekdays: [], workHours: '', siteRules: ' ' })).toBe('每天可施工・須知還沒寫')
    expect(invoiceNow({ buyerType: '', buyerName: '', taxId: '', carrier: '' })).toBe('不填')
    expect(invoiceNow({ buyerType: 'company', buyerName: '陳氏', taxId: '', carrier: '' })).toBe('公司・陳氏')
  })

  it('reads the part back from the link that asked for it', () => {
    const path = caseFormPath(3, 'permit', '/cases/3')
    expect(path).toBe('/cases/3/edit?return=%2Fcases%2F3#case-permit')
    expect(askedFormPart(new URL(path, 'http://x').hash)).toBe('permit')
    expect(askedFormPart('#other')).toBeUndefined()
  })
})
