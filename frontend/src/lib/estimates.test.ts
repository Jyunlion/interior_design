import { describe, expect, it } from 'vitest'
import type { EstimateInput, EstimateSuggestion } from '../api/types.ts'
import {
  applySuggestion,
  basisText,
  blankLines,
  budgetText,
  clientEstimate,
  estimateMessage,
  estimateProblem,
  leftOutText,
  lineWarning,
  newEstimateLine,
  newLineProblem,
  rangeText,
  sourceText,
  settleAmount,
  toEstimateDraft,
  toEstimateInput,
  unusedExclusions,
  withoutBlankLines,
  withoutUnreadable,
} from './estimates.ts'

const input: EstimateInput = {
  areaMilli: 28500,
  houseType: 'resale',
  level: 'standard',
  taxRate: 5,
  lines: [
    { name: '水電', included: true, low: 310000, high: 400000, basis: 'cases', cases: 3 },
    { name: '木作', included: true, low: 400000, high: 550000, basis: 'manual', cases: 0 },
    { name: '冷氣', included: false, low: 0, high: 0, basis: '', cases: 0 },
  ],
  raises: '更換建材',
  lowers: '保留地板',
}

const suggestion = (lines: EstimateSuggestion['lines'], raises = '更換建材'): EstimateSuggestion => ({
  source: { cases: 3, sameHouseType: true, missingArea: 0, needed: 3, from: '2026-01-05', to: '2026-10-20' },
  lines,
  raises,
  lowers: '保留地板',
})

describe('estimate amounts', () => {
  it('matches the worked example of the plan', () => {
    const shown = clientEstimate(input)
    expect(shown.subtotal).toEqual({ low: 710000, high: 950000 })
    expect(shown.tax).toEqual({ low: 35500, high: 47500 })
    expect(shown.total).toEqual({ low: 745500, high: 997500 })
    expect(shown.excluded).toEqual(['冷氣'])
  })

  it('keeps every value through the form', () => {
    expect(toEstimateInput(toEstimateDraft(input))).toEqual(input)
  })
})

describe('estimate problems', () => {
  const draft = toEstimateDraft(input)
  const withElectric = (low: string, high: string) => ({ ...draft, lines: draft.lines.map((line) => (line.name === '水電' ? { ...line, low, high } : line)) })

  it('accepts a complete estimate and names what is missing', () => {
    expect(estimateProblem(draft)).toBeNull()
    expect(estimateProblem({ ...draft, area: 'abc' })?.field).toBe('area')
    expect(estimateProblem({ ...draft, houseType: '' })?.field).toBe('houseType')
    expect(estimateProblem({ ...draft, lines: draft.lines.filter((line) => !line.included) })?.field).toBe('lines')
    expect(estimateProblem(withElectric('', '400,000'))?.message).toBe('「水電」要填最低和最高金額')
    expect(estimateProblem(withElectric('500,000', '400,000'))?.message).toBe('「水電」的最高金額不能比最低少')
    expect(estimateProblem(withElectric('30萬', '400,000'))).toBeNull()
    expect(estimateProblem(withElectric('30k', '400,000'))?.message).toBe('「水電」的金額看不懂，請填整數金額，例如 300,000 或 30 萬')
  })

  it('leaves a range that is upside down or half filled out of the total', () => {
    const upsideDown = withElectric('500,000', '400,000')
    expect(clientEstimate(toEstimateInput(upsideDown)).total).toEqual({ low: 420000, high: 577500 })
    expect(clientEstimate(toEstimateInput(withElectric('500,000', ''))).total).toEqual({ low: 420000, high: 577500 })
    expect(leftOutText(upsideDown.lines, null)).toBe('「水電」金額還沒填對，沒有算進去')
    expect(leftOutText(draft.lines, null)).toBe('')
  })

  it('saves the earlier amount while the text is unreadable and leaves it out of the shown total', () => {
    const unreadable = withElectric('30k', '45萬')
    expect(toEstimateInput(unreadable).lines[0]).toMatchObject({ low: 310000, high: 450000 })
    expect(clientEstimate(toEstimateInput(withoutUnreadable(unreadable))).total).toEqual({ low: 420000, high: 577500 })
    const settled = settleAmount({ ...draft.lines[0], low: '32萬' }, 'low')
    expect(settled).toMatchObject({ low: '320,000', kept: { low: 320000, high: 400000 } })
    expect(toEstimateInput({ ...draft, lines: [{ ...settled, low: '' }] }).lines[0].low).toBe(0)
  })

  it('warns at the line once the designer pauses, not while typing', () => {
    const [upsideDown] = withElectric('500,000', '400,000').lines
    const [halfFilled] = withElectric('500,000', '').lines
    expect(lineWarning(upsideDown, null)).toBe('「水電」的最高金額不能比最低少')
    expect(lineWarning(upsideDown, { key: upsideDown.key, typing: true })).toBe('')
    expect(lineWarning(upsideDown, { key: upsideDown.key, typing: false })).toBe('「水電」的最高金額不能比最低少')
    expect(lineWarning(halfFilled, { key: halfFilled.key, typing: false })).toBe('')
    expect(lineWarning(halfFilled, null)).toBe('「水電」要填最低和最高金額')
    expect(lineWarning(newEstimateLine('油漆', true), null)).toBe('')
  })

  it('finds blank groups without touching half filled or excluded ones', () => {
    const lines = [...draft.lines, newEstimateLine('油漆', true)]
    expect(blankLines(lines).map((line) => line.name)).toEqual(['油漆'])
    expect(withoutBlankLines(lines).map((line) => line.name)).toEqual(['水電', '木作', '冷氣'])
    expect(blankLines(withElectric('1', '').lines)).toEqual([])
  })

  it('rejects the same trade under another name', () => {
    expect(newLineProblem(draft.lines, '水電工程')).toBe('已經有「水電」了')
    expect(newLineProblem(draft.lines, '  ')).toBe('請填項目名稱')
    expect(newLineProblem(draft.lines, '油漆')).toBe('')
    expect(unusedExclusions(draft.lines)).toEqual(['家電', '活動家具', '窗簾', '設計費'])
  })
})

describe('applySuggestion', () => {
  const next = suggestion(
    [
      { name: '水電', included: true, low: 200000, high: 260000, basis: 'cases', cases: 4 },
      { name: '木作', included: true, low: 1000, high: 2000, basis: 'cases', cases: 4 },
      { name: '油漆', included: true, low: 90000, high: 120000, basis: 'cases', cases: 4 },
      { name: '防水', included: true, low: 50000, high: 60000, basis: 'cases', cases: 4 },
      { name: '拆除', included: true, low: 0, high: 0, basis: '', cases: 2 },
    ],
    '老屋的說明',
  )

  it('updates suggested numbers, keeps typed ones and does not bring back removed groups', () => {
    const applied = applySuggestion(toEstimateDraft(input), next, suggestion([]), ['防水工程'])
    expect(applied.lines.map(({ name, low, basis }) => [name, low, basis])).toEqual([
      ['水電', '200,000', 'cases'],
      ['木作', '400,000', 'manual'],
      ['冷氣', '', ''],
      ['油漆', '90,000', 'cases'],
    ])
    expect(applied.raises).toBe('老屋的說明')
    expect(applySuggestion({ ...toEstimateDraft(input), raises: '自己寫的' }, next, suggestion([]), []).raises).toBe('自己寫的')
  })

  it('clears a suggested number that no longer has a basis', () => {
    expect(applySuggestion(toEstimateDraft(input), suggestion([]), null, []).lines[0]).toMatchObject({ low: '', high: '', basis: '', cases: 0 })
  })
})

describe('estimate texts', () => {
  it('says where numbers come from', () => {
    expect(basisText({ basis: 'cases', cases: 5 })).toBe('依 5 個舊案')
    expect(basisText({ basis: '', cases: 2 })).toBe('只有 2 個舊案，請自己填')
    expect(basisText({ basis: '', cases: 0 })).toBe('請自己填')
    const source = suggestion([]).source
    expect(sourceText(source, '中古屋')).toContain('3 個中古屋舊案')
    expect(sourceText({ ...source, sameHouseType: false }, '老屋翻新')).toContain('全部 3 個舊案（同屋況的不到 3 個）')
    expect(sourceText({ ...source, cases: 1, missingArea: 2 }, '老屋翻新')).toContain('只有 1 個，不到 3 個就不建議金額')
    expect(sourceText({ ...source, cases: 1, missingArea: 2 }, '老屋翻新')).toContain('另有 2 個簽過的案件沒填坪數')
  })

  it('compares the range with the budget', () => {
    const total = { low: 700000, high: 1000000 }
    expect(budgetText(0, total)).toBeNull()
    expect(budgetText(1000000, total)).toEqual({ text: '最高也在預算內', over: false })
    expect(budgetText(800000, total)?.text).toBe('最高會超出預算 NT$\u00a0200,000')
    expect(budgetText(600000, total)?.text).toBe('最低也超出預算 NT$\u00a0100,000')
  })

  it('tells the client it is not a quote', () => {
    const message = estimateMessage({ name: '林宅', clientName: '林小姐' }, { version: 1, total: { low: 745500, high: 997500 }, taxRate: 5 })
    expect(message).toContain('這是概算，不是報價')
    expect(message).toContain('（含稅）')
    expect(rangeText({ low: 5, high: 5 })).toBe('NT$\u00a05')
  })
})
