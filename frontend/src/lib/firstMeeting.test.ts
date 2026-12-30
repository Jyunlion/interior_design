import { describe, expect, it } from 'vitest'
import type { FirstMeeting, FirstMeetingAnswer, FirstMeetingIntake, Need } from '../api/types.ts'
import { answersByKey, answerText, blankAnswer, isSettled, knownAnswer, meetingQuestions, readArea, startingAnswer, toggledPick, withPeople } from './firstMeeting.ts'
import { meetingOutcome, startsUnpicked } from './firstMeetingNeeds.ts'
import { emptyLifestyle } from './intakeLifestyle.ts'
import { needSuggestions } from './needSuggestions.ts'

const today = '2026-12-24'
const emptyCase = { name: '林宅', budget: 0, areaPing: 0, startOn: '', finishOn: '', siteRules: '' }
const noAnswers = {}

function meeting(change: Partial<FirstMeeting> = {}): FirstMeeting {
  return { case: emptyCase, answers: [], ownQuestions: [], needs: [], rooms: [], intake: null, photos: [], done: false, ...change }
}

function survey(change: Partial<FirstMeetingIntake> = {}): FirstMeetingIntake {
  return { budget: 0, budgetText: '', houseType: '', finishBy: '', spaces: '', lifestyle: emptyLifestyle, ...change }
}

function answer(key: string, change: Partial<FirstMeetingAnswer>): FirstMeetingAnswer {
  return { ...blankAnswer(key), ...change }
}

function need(text: string, change: Partial<Need> = {}): Need {
  return { id: 1, space: '全室', text, priority: 'want', clientNote: '', addedByClient: false, status: 'open', skipReason: '', sourceKey: '', needsReview: false, createdAt: '', ...change }
}

const question = (shown: FirstMeeting, key: string) => meetingQuestions(shown, noAnswers).find((each) => each.key === key)!
const outcome = (shown: FirstMeeting, ...given: FirstMeetingAnswer[]) => meetingOutcome(shown, answersByKey(given), today)
const lines = (shown: FirstMeeting, ...given: FirstMeetingAnswer[]) => outcome(shown, ...given).needs.map(({ space, text, priority }) => `${space}|${text}|${priority}`)

describe('the questions', () => {
  it('starts from the tapped rooms and still asks for the exact area', () => {
    const shown = meeting({ intake: survey({ areaText: '20-30 坪', spaces: '廚房要中島', lifestyle: { ...emptyLifestyle, rooms: ['master', 'closet'] } }) })
    const question = (key: string) => meetingQuestions(shown, {}).find((each) => each.key === key)!
    expect(startingAnswer(question('spaces'), shown, {})).toMatchObject({ picked: ['master', 'closet'], note: '廚房要中島' })
    expect(knownAnswer(question('spaces'), shown)?.text).toBe('主臥、更衣室；廚房要中島')
    expect(knownAnswer(question('area'), shown)).toEqual({ text: '20-30 坪', source: '需求調查', settled: false })
  })

  it('asks about children and elders only when they live there', () => {
    const keys = (shown: FirstMeeting, ...given: FirstMeetingAnswer[]) => meetingQuestions(shown, answersByKey(given)).map(({ key }) => key)
    expect(keys(meeting())).not.toEqual(expect.arrayContaining(['childCare']))
    expect(keys(meeting(), answer('household', { picked: ['adults:2', 'elders:1'] }))).toContain('elderCare')
    expect(keys(meeting({ intake: survey({ lifestyle: { ...emptyLifestyle, children: 1 } }) }))).toContain('childCare')
    expect(keys(meeting({ needs: [need('小孩 1 位同住', { priority: 'fact' })] }))).toContain('childCare')
  })

  it('shows what the survey, the case or the needs list already says', () => {
    const shown = meeting({
      case: { ...emptyCase, budget: 1_500_000, finishOn: '2027-06-30' },
      intake: survey({ budget: 1_500_000, budgetText: '120-150', finishBy: '2027-06', lifestyle: { ...emptyLifestyle, adults: 2, children: 1, pets: ['cat'] } }),
      needs: [need('下廚：幾乎每天', { space: '廚房' }), need('主浴漏水', { space: '主浴' })],
    })
    const known = (key: string) => knownAnswer(question(shown, key), shown)
    expect(known('budget')).toEqual({ text: '120-150，最高 NT$ 1,500,000（150 萬）', source: '案件資料', settled: true })
    expect(known('moveIn')).toMatchObject({ text: '預計 2027/6/30 完工', settled: true })
    expect(known('household')).toMatchObject({ text: '大人 2 位、小孩 1 位', source: '需求調查' })
    expect(known('pets')?.text).toBe('貓')
    expect(known('cooking')).toMatchObject({ text: '廚房 下廚：幾乎每天', source: '需求清單', settled: true })
    expect(known('problems')).toMatchObject({ text: '主浴漏水', settled: false })
    expect(known('decider')).toBeNull()
  })

  it('still asks for a budget the survey only wrote in words', () => {
    const shown = meeting({ intake: survey({ budgetText: '看狀況' }) })
    expect(knownAnswer(question(shown, 'budget'), shown)).toEqual({ text: '看狀況', source: '需求調查', settled: false })
    expect(isSettled(question(shown, 'budget'), shown, {})).toBe(false)
  })

  it('starts from the survey and lets her take the last choice off', () => {
    const shown = meeting({ intake: survey({ lifestyle: { ...emptyLifestyle, pets: ['cat'] } }) })
    const pets = question(shown, 'pets')
    const start = startingAnswer(pets, shown, {})
    expect(start.picked).toEqual(['cat'])
    const off = toggledPick(pets, start, 'cat')
    expect(startingAnswer(pets, shown, { pets: off }).picked).toEqual([])
    expect(toggledPick(pets, toggledPick(pets, off, 'dog'), 'none').picked).toEqual(['none'])
    expect(toggledPick(pets, answer('pets', { picked: ['none'] }), 'dog').picked).toEqual(['dog'])
  })

  it('writes the answer in short', () => {
    const shown = meeting()
    const people = withPeople(withPeople(blankAnswer('household'), 'adults', 2), 'children', 1)
    expect(answerText(question(shown, 'household'), withPeople(people, 'children', 0))).toBe('大人 2 位')
    expect(answerText(question(shown, 'budget'), answer('budget', { value: '120-150' }))).toBe('120-150 萬')
    expect(answerText(question(shown, 'moveIn'), answer('moveIn', { value: '2027-06-30', note: '租約到期' }))).toBe('2027/6/30；租約到期')
    expect(['28', '約 28.5 坪', '不知道'].map(readArea)).toEqual([28, 28.5, null])
  })
})

describe('turning answers into needs and case fields', () => {
  it('puts them in the right space with a sensible priority', () => {
    expect(lines(
      meeting(),
      answer('household', { picked: ['adults:2', 'children:1', 'elders:1'] }),
      answer('elderCare', { picked: ['rail'] }),
      answer('problems', { picked: ['leak', 'noise'], note: '主臥有壁癌。主浴天花板漏水' }),
      answer('keep', { picked: ['piano'], note: '阿嬤的五斗櫃' }),
      answer('spaces', { picked: ['kitchen', 'study'], note: '廚房要中島' }),
      answer('workHome', { picked: ['daily'] }),
      answer('stylesDisliked', { picked: ['industrial'] }),
      answer('building', { picked: ['weekend', 'deposit'] }),
    )).toEqual([
      '全室|大人 2 位同住|fact',
      '全室|小孩 1 位同住|fact',
      '全室|長輩 1 位同住|fact',
      '客廳|保留或沿用鋼琴|must',
      '全室|保留或沿用：阿嬤的五斗櫃|must',
      '全室|不要的風格：工業風|must',
      '浴室|長輩：浴室裝扶手|must',
      '全室|太吵，要處理|want',
      '主臥|有壁癌|must',
      '主浴|天花板漏水|must',
      '全室|大樓規定：假日不能施工、要付保證金|fact',
      '書房|要重新規劃|want',
      '廚房|要中島|want',
      '全室|幾乎每天在家工作|fact',
    ])
  })

  it('keeps budget talk, dates and who decides out of the needs', () => {
    const { needs, fills } = outcome(
      meeting(),
      answer('budget', { value: '120-150 萬', note: '其實可以到 200' }),
      answer('area', { value: '28' }),
      answer('handover', { value: '2027-03-01', note: '建商可能延後' }),
      answer('moveIn', { value: '2027-06-30' }),
      answer('house', { picked: ['old'], note: '屋齡 30 年' }),
      answer('decider', { picked: ['couple'], note: '太太說了算' }),
      answer('pets', { picked: ['none'] }),
      answer('problems', { picked: ['leak'], skipped: true }),
    )
    expect(needs).toEqual([])
    expect(fills.map(({ field, value }) => [field, value])).toEqual([['budget', 1_500_000], ['areaPing', 28], ['startOn', '2027-03-01'], ['finishOn', '2027-06-30']])
    expect(outcome(meeting(), answer('handover', { value: '2026-12-01' })).fills).toEqual([])
  })

  it('turns every answer into a need or case data, or says that it stays here', () => {
    const everywhere = meeting({ needs: [need('長輩 1 位同住', { priority: 'fact' }), need('小孩 1 位同住', { priority: 'fact' })], ownQuestions: [{ id: 3, text: '有沒有神明桌？', retired: false }] })
    const fromPick: Record<string, string[]> = { household: ['adults:2', 'children:2', 'elders:2'] }
    const typed: Record<string, string> = { budget: '120-150 萬', area: '28', handover: '2027-03-01', moveIn: '2027-06-30' }
    const stays: string[] = []
    for (const { key, options } of meetingQuestions(everywhere, noAnswers)) {
      const picks = [...(fromPick[key] ?? []), ...options.map((option) => option.key)].filter((pick) => pick !== 'none').map((pick) => answer(key, { picked: [pick] }))
      const parts = [...picks, ...(typed[key] ? [answer(key, { value: typed[key] })] : []), answer(key, { note: '她自己寫的一句話' })]
      for (const part of parts) {
        const { needs, fills, conflicts, kept } = outcome(everywhere, part)
        const said = `${key}:${part.picked[0] ?? (part.value ? 'value' : 'note')}`
        expect([said, needs.length + fills.length + conflicts.length > 0]).toEqual([said, kept.length === 0])
        stays.push(...kept.map(() => said))
      }
    }
    expect(stays).toEqual([
      'budget:unsure', 'budget:note', 'handover:have', 'handover:note', 'house:new', 'house:resale', 'house:old', 'house:note', 'area:note', 'workHome:never',
      'decider:self', 'decider:couple', 'decider:parents', 'decider:note',
    ])
  })

  it('makes a need of moving in before the new year, and lists the rest of a half used answer', () => {
    expect(lines(meeting(), answer('moveIn', { picked: ['newYear'], note: '租約到六月底' }), answer('handover', { picked: ['living'] }))).toEqual(['全室|想在過年前搬進去|fact', '全室|租約到六月底|fact', '全室|現在住在裡面|fact'])
    const listed = need('想在過年前搬進去', { priority: 'fact', sourceKey: 'meeting:moveIn=想在過年前搬進去' })
    expect(outcome(meeting({ needs: [listed] }), answer('moveIn', { picked: ['newYear'] }))).toEqual({ needs: [], fills: [], conflicts: [], kept: [] })
    expect(isSettled(question(meeting({ needs: [listed] }), 'moveIn'), meeting({ needs: [listed] }), {})).toBe(true)
    expect(outcome(meeting(), answer('budget', { value: '120-150 萬', note: '其實可以到 200' })).kept).toEqual([{ ask: '裝潢預算大概多少？', text: '其實可以到 200' }])
  })

  it('never offers to overwrite the case but says what differs', () => {
    const shown = meeting({ case: { ...emptyCase, budget: 1_200_000, areaPing: 28 } })
    expect(outcome(shown, answer('budget', { value: '150 萬' }), answer('area', { value: '28' }))).toEqual({
      needs: [], fills: [], kept: [], conflicts: [{ what: '預算', listed: '案件寫 NT$ 1,200,000（120 萬）', asked: 'NT$ 1,500,000（150 萬）' }],
    })
  })

  it('offers nothing twice, also after she reworded a need', () => {
    const given = [answer('pets', { picked: ['cat'] }), answer('cooking', { picked: ['daily'] }), answer('spaces', { note: '主臥要更衣室' })]
    const first = outcome(meeting(), ...given).needs
    const listed = first.map((each, id) => need(each.text, { ...each, id }))
    expect(outcome(meeting({ needs: listed }), ...given).needs).toEqual([])
    const reworded = listed.map((each) => ({ ...each, text: `${each.text}（改過）` }))
    expect(outcome(meeting({ needs: reworded }), ...given)).toEqual({ needs: [], fills: [], conflicts: [], kept: [] })
  })

  it('says so when the list has another answer to the same question', () => {
    const shown = meeting({ needs: [need('小孩 1 位同住', { priority: 'fact', sourceKey: 'intake:children' })] })
    const { needs, conflicts } = outcome(shown, answer('household', { picked: ['children:2'] }))
    expect(needs).toEqual([])
    expect(conflicts).toEqual([{ what: '需求', listed: '清單寫「小孩 1 位同住」', asked: '小孩 2 位同住' }])
  })

  it('takes the survey along, except where she got another answer', () => {
    const intake = survey({ spaces: '廚房要中島', lifestyle: { ...emptyLifestyle, children: 1, pets: ['cat'], keepItems: ['piano'] } })
    const shown = meeting({ intake })
    expect(lines(shown, answer('household', { picked: ['children:2'] }), answer('keep', { picked: ['none'] }))).toEqual(['全室|小孩 2 位同住|fact', '廚房|要中島|want', '全室|家裡有養貓|fact'])
    const added = outcome(shown).needs.map((each, id) => need(each.text, { ...each, id }))
    expect(needSuggestions({ needs: added, rooms: [], intake })).toEqual([])
  })

  it('leaves her own questions unpicked until she chooses them', () => {
    const shown = meeting({ ownQuestions: [{ id: 3, text: '有沒有神明桌？', retired: false }] })
    const { needs } = outcome(shown, answer('own:3', { note: '有，放客廳' }), answer('pets', { picked: ['dog'] }))
    expect(needs.map(({ space, text }) => `${space}|${text}`)).toEqual(['全室|家裡有養狗', '客廳|有沒有神明桌：有，放客廳'])
    expect(needs.map((each) => startsUnpicked(each, []))).toEqual([false, true])
  })
})
