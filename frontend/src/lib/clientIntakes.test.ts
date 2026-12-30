import { describe, expect, it } from 'vitest'
import type { ClientIntake } from '../api/types.ts'
import { caseDraftFromIntake, intakeAreaText, intakeMessage, monthWithin, parseAreaPing, readIntakeArea, intakeStatus, intakeSummary, intakeTitle } from './clientIntakes.ts'
import { formatBudget, intakeBudgetPreview, parseBudget, readIntakeBudget, wanFromBudget } from './intakeBudget.ts'
import { emptyLifestyle, toggleStyle } from './intakeLifestyle.ts'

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
  lifestyle: emptyLifestyle,
  photoIds: [],
  referencePhotoIds: [],
  createdAt: '2026-12-01T00:00:00Z',
  submittedAt: '2026-12-02T00:00:00Z',
  updatedAt: '2026-12-02T00:00:00Z',
  disabledAt: null,
  caseId: null,
  convertedAt: null,
  lastOpenedAt: null,
  openCount: 0,
  lastRemindedAt: null, remindCount: 0,
}

describe('clientIntakes', () => {
  it('converts budget between 萬 and NT$', () => {
    expect(parseBudget('150')).toBe(1500000)
    expect(parseBudget('')).toBe(0)
    expect(parseBudget('abc')).toBeNull()
    expect(parseBudget('-1')).toBeNull()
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
      budget: 1500000,
    })
    expect(caseDraftFromIntake(intake).notes).toContain('新客需求調查\n預算')
  })

  it('writes the lifestyle answers into the case note in plain Chinese', () => {
    const lifestyle = {
      adults: 2,
      children: 1,
      elders: 0,
      pets: ['dog', 'cat'],
      cooking: 'daily',
      storage: ['hidden', 'clothes'],
      keepItems: ['piano'],
      keepNote: '阿嬤的五斗櫃',
      stylesLiked: ['nordic', 'cream'],
      stylesDisliked: ['industrial'],
      styleNote: '不要太暗',
    }
    expect(caseDraftFromIntake({ ...intake, lifestyle }).notes?.split('\n').slice(6)).toEqual([
      '同住成員：大人 2 位、小孩 1 位',
      '寵物：貓、狗',
      '下廚：幾乎每天',
      '收納習慣：衣服鞋包多、喜歡收進櫃子',
      '保留或沿用：鋼琴；阿嬤的五斗櫃',
      '喜歡的風格：北歐、奶油風',
      '不喜歡的風格：工業風',
      '風格補充：不要太暗',
    ])
  })

  it('moves a style between liked and disliked instead of keeping both', () => {
    const liked = toggleStyle(emptyLifestyle, 'stylesLiked', 'nordic')
    expect(liked.stylesLiked).toEqual(['nordic'])
    expect(toggleStyle(liked, 'stylesDisliked', 'nordic')).toMatchObject({ stylesLiked: [], stylesDisliked: ['nordic'] })
    expect(toggleStyle(liked, 'stylesLiked', 'nordic').stylesLiked).toEqual([])
  })

  it('names and greets the prospect', () => {
    expect(intakeTitle({ label: '', contactName: '' })).toBe('未命名的新客')
    expect(intakeTitle({ label: '王小姐', contactName: '' })).toBe('王小姐')
    const message = intakeMessage('王小姐', 'https://x/s/t')
    expect(message).toContain('王小姐您好')
    expect(message).toContain('https://x/s/t')
    expect(intakeMessage('', 'u').startsWith('您好')).toBe(true)
  })

  it('marks a link the prospect opened but has not filled', () => {
    const waiting: ClientIntake = { ...intake, status: 'waiting', submittedAt: null, updatedAt: null }
    const opened: ClientIntake = { ...waiting, id: 2, lastOpenedAt: '2026-12-14T00:00:00Z', openCount: 1 }
    expect(intakeStatus(waiting).text).toBe('未填')
    expect(intakeStatus(opened).text).toBe('已看過、未填')
    expect(intakeStatus({ ...opened, status: 'submitted' }).text).toBe('已填')
  })

  it('reads budgets written with units, commas or full-width digits', () => {
    expect(parseBudget('120萬')).toBe(1200000)
    expect(parseBudget('約 120 萬元')).toBe(1200000)
    expect(parseBudget('1,200,000')).toBe(1200000)
    expect(parseBudget('NT$1,200,000元')).toBe(1200000)
    expect(parseBudget('85.5')).toBe(855000)
    expect(parseBudget('１２０萬')).toBe(1200000)
    expect(parseBudget('500元')).toBe(500)
    expect(parseBudget('100-150萬')).toBeNull()
    expect(parseBudget('一百萬')).toBeNull()
    expect(parseBudget('2000000萬')).toBeNull()
  })

  it.each([
    ['120-150', 1500000, '120-150'],
    ['120~150萬', 1500000, '120~150萬'],
    ['120 萬～150 萬', 1500000, '120 萬～150 萬'],
    ['1,200,000 - 1,500,000', 1500000, '1,200,000 - 1,500,000'],
    ['一百到一百五十萬', 1500000, '一百到一百五十萬'],
    ['一百多萬', 1000000, '一百多萬'],
    ['100多萬', 1000000, '100多萬'],
    ['一百五十萬左右', 1500000, '一百五十萬左右'],
    ['一百五', 1500000, '一百五'],
    ['一百零五萬', 1050000, '一百零五萬'],
    ['十幾萬', 100000, '十幾萬'],
    ['兩百萬以內', 2000000, '兩百萬以內'],
    ['1-2百萬', 2000000, '1-2百萬'],
    ['300 萬以上', 0, '300 萬以上'],
    ['200萬起', 0, '200萬起'],
    ['100 萬以內', 1000000, '100 萬以內'],
    ['幾百萬', 0, '幾百萬'],
    ['還沒想好', 0, '還沒想好'],
    [' 120 萬 ', 1200000, ''],
    ['', 0, ''],
  ])('reads the loosely typed budget %s', (typed, budget, budgetText) => {
    expect(readIntakeBudget(typed)).toEqual({ budget, budgetText })
  })

  it('refuses amounts beyond the limit and stays fast on long digits', () => {
    expect(readIntakeBudget('200000-300000萬')).toBeNull()
    expect(readIntakeBudget(`${'1'.repeat(39)}x`)).toEqual({ budget: 0, budgetText: `${'1'.repeat(39)}x` })
  })

  it('keeps the typed range beside the number it is compared with', () => {
    const ranged: ClientIntake = { ...intake, budget: 1500000, budgetText: '120-150' }
    expect(intakeSummary(ranged)[0]).toBe('預算：120-150，最高 NT$ 1,500,000（150 萬）')
    expect(caseDraftFromIntake(ranged)).toMatchObject({ budget: 1500000, notes: expect.stringContaining('預算：120-150，') })
    expect(intakeSummary({ ...intake, budget: 0, budgetText: '還沒想好' })[0]).toBe('預算：還沒想好')
    expect(intakeBudgetPreview('一百多萬')).toBe('約 NT$ 1,000,000')
    expect(intakeBudgetPreview('還沒想好')).toBe('會照您寫的內容傳給設計師')
    expect(wanFromBudget(ranged.budget)).toBe('150')
  })

  it('keeps an area range as words, never as one number', () => {
    expect(readIntakeArea('20-30 坪')).toEqual({ areaPing: 0, areaText: '20-30 坪' })
    expect(readIntakeArea('25~30')).toEqual({ areaPing: 0, areaText: '25~30' })
    expect(readIntakeArea('50 坪以上')).toEqual({ areaPing: 0, areaText: '50 坪以上' })
    expect(readIntakeArea('28坪')).toEqual({ areaPing: 28, areaText: '' })
    expect(readIntakeArea('30-20')).toBeNull()
    expect(readIntakeArea('三十坪')).toBeNull()
    expect(intakeAreaText({ areaPing: 0, areaText: '25~30' })).toBe('25~30 坪')
    const ranged: ClientIntake = { ...intake, areaPing: 0, areaText: '20-30 坪', lifestyle: { ...emptyLifestyle, rooms: ['closet', 'master'] } }
    expect(caseDraftFromIntake(ranged)).toMatchObject({ areaPing: 0, notes: expect.stringContaining('坪數：20-30 坪\n') })
    expect(intakeSummary(ranged)).toContain('想要的空間：主臥、更衣室')
  })

  it('turns months from today into a finish month', () => {
    expect(monthWithin('2026-12-30', 3)).toBe('2027-03')
    expect(monthWithin('2026-08-31', 6)).toBe('2027-02')
  })

  it('reads areas written with 坪', () => {
    expect(parseAreaPing('28坪')).toBe(28)
    expect(parseAreaPing('28.5 坪')).toBe(28.5)
    expect(parseAreaPing('約30坪')).toBe(30)
    expect(parseAreaPing('')).toBe(0)
    expect(parseAreaPing('30平方公尺')).toBeNull()
    expect(parseAreaPing('20000')).toBeNull()
  })
})
