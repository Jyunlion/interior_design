import { describe, expect, it } from 'vitest'
import type { ClientIntake } from '../api/types.ts'
import { budgetFromWan, caseDraftFromIntake, formatBudget, intakeMessage, intakeSummary, intakeTitle } from './clientIntakes.ts'

const intake: ClientIntake = {
  id: 1,
  token: 't',
  label: '王小姐',
  note: '朋友介紹',
  status: 'submitted',
  contactName: '王美麗',
  phone: '0912345678',
  address: '台北市大安區',
  areaPing: 32.5,
  budget: 1500000,
  houseType: 'resale',
  spaces: '三房兩廳',
  finishBy: '2027-06',
  photoIds: [],
  createdAt: '2026-12-01T00:00:00Z',
  submittedAt: '2026-12-02T00:00:00Z',
  updatedAt: '2026-12-02T00:00:00Z',
  disabledAt: null,
  caseId: null,
  convertedAt: null,
}

describe('clientIntakes', () => {
  it('converts budget between 萬 and NT$', () => {
    expect(budgetFromWan('150')).toBe(1500000)
    expect(budgetFromWan('')).toBe(0)
    expect(budgetFromWan('abc')).toBeNull()
    expect(budgetFromWan('-1')).toBeNull()
    expect(formatBudget(1500000)).toBe('NT$ 1,500,000（150 萬）')
    expect(formatBudget(0)).toBe('')
  })

  it('summarises answers and pre-fills a case draft', () => {
    expect(intakeSummary(intake)).toEqual(['預算：約 NT$ 1,500,000（150 萬）', '屋況：中古屋', '坪數：32.5 坪', '希望完工：2027 年 06 月', '空間需求：三房兩廳'])
    expect(caseDraftFromIntake(intake)).toMatchObject({
      name: '王美麗 台北市大安區',
      clientName: '王美麗',
      clientPhone: '0912345678',
      address: '台北市大安區',
      areaPing: 32.5,
    })
    expect(caseDraftFromIntake(intake).notes).toContain('新客需求調查\n預算')
  })

  it('names and greets the prospect', () => {
    expect(intakeTitle({ label: '', contactName: '' })).toBe('未命名的新客')
    expect(intakeTitle({ label: '王小姐', contactName: '' })).toBe('王小姐')
    const message = intakeMessage('王小姐', 'https://x/s/t')
    expect(message).toContain('王小姐您好')
    expect(message).toContain('https://x/s/t')
    expect(intakeMessage('', 'u').startsWith('您好')).toBe(true)
  })
})
