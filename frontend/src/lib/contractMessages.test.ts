import { describe, expect, it } from 'vitest'
import { contractMessage, contractReminderMessage } from './contractMessages.ts'

const caseData = { name: '林宅', clientName: '林小姐' }
const contract = { version: 1, signableFrom: '2026-12-31', facts: { total: 1000000, taxRate: 5 } }

describe('contract messages', () => {
  it('say from when the client may sign while the review period runs', () => {
    expect(contractMessage(caseData, contract, '2026-12-23')).toBe(
      '林小姐您好，「林宅」的工程合約書整理好了，合約總價 NT$ 1,000,000（含稅）。請點連結慢慢看，有問題可以直接在連結上問我；12/31（四）起可以在同一個連結簽名：',
    )
  })

  it('ask for the signature once the review period has passed', () => {
    expect(contractMessage(caseData, { ...contract, version: 2, facts: { total: 900000, taxRate: 0 } }, '2026-12-31')).toBe(
      '林小姐您好，「林宅」的工程合約書更新成第 2 版了，合約總價 NT$ 900,000。請點連結看完，有問題可以直接在連結上問我；沒問題的話請在連結上簽名：',
    )
  })

  it('remind without pressing', () => {
    expect(contractReminderMessage(caseData, 1000000, 'https://a.tw/s/1')).toBe(
      '林小姐您好，之前傳給您的工程合約書（合約總價 NT$ 1,000,000），不知道您看過了嗎？有問題都可以在連結上問我；沒問題的話麻煩在連結上簽名，謝謝！\nhttps://a.tw/s/1',
    )
  })
})
