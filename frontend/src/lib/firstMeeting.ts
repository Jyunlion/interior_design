import type { FirstMeeting, FirstMeetingAnswer, FirstMeetingIntake, FirstMeetingQuestion, Need } from '../api/types.ts'
import { formatBudget, intakeBudgetText, readIntakeBudget } from './intakeBudget.ts'
import { cookingOptions, emptyLifestyle, householdOptions, type IntakeOption, keepOptions, petOptions, storageOptions, styleOptions } from './intakeLifestyle.ts'
import { usualPriority } from './needs.ts'
import { formatPlanDay } from './plannedDates.ts'

export type MeetingAnswers = Record<string, FirstMeetingAnswer>

export type QuestionKind = 'choice' | 'people' | 'budget' | 'area' | 'date' | 'text'

export type MeetingQuestion = {
  key: string
  ask: string
  topic: string
  kind: QuestionKind
  options: IntakeOption[]
  single?: boolean
  notePlaceholder?: string
  ownId?: number
}

export const maxMeetingNote = 300
export const maxMeetingQuestion = 100
export const noneOfThese = 'none'

export const houseOptions: IntakeOption[] = [
  { key: 'new', label: '新成屋' },
  { key: 'resale', label: '中古屋' },
  { key: 'old', label: '老屋' },
]

export const problemOptions: IntakeOption[] = [
  { key: 'leak', label: '漏水' },
  { key: 'mold', label: '壁癌' },
  { key: 'power', label: '會跳電' },
  { key: 'sockets', label: '插座不夠' },
  { key: 'pipes', label: '水管老舊' },
  { key: 'damp', label: '潮濕' },
  { key: 'dark', label: '採光不好' },
  { key: 'noise', label: '太吵' },
]

export const spaceOptions: IntakeOption[] = [
  { key: 'living', label: '客廳' },
  { key: 'dining', label: '餐廳' },
  { key: 'kitchen', label: '廚房' },
  { key: 'bath', label: '浴室' },
  { key: 'master', label: '主臥' },
  { key: 'second', label: '次臥' },
  { key: 'kids', label: '小孩房' },
  { key: 'study', label: '書房' },
  { key: 'balcony', label: '陽台' },
  { key: 'whole', label: '全室' },
]

export const elderCareOptions: IntakeOption[] = [
  { key: 'step', label: '不要有門檻' },
  { key: 'rail', label: '浴室裝扶手' },
  { key: 'slip', label: '浴室要防滑' },
  { key: 'light', label: '晚上要有夜燈' },
]

export const childCareOptions: IntakeOption[] = [
  { key: 'corner', label: '家具要圓角' },
  { key: 'desk', label: '要有書桌' },
  { key: 'toys', label: '玩具要好收' },
]

export const workHomeOptions: IntakeOption[] = [
  { key: 'never', label: '不會' },
  { key: 'sometimes', label: '偶爾' },
  { key: 'daily', label: '幾乎每天' },
]

export const buildingOptions: IntakeOption[] = [
  { key: 'weekend', label: '假日不能施工' },
  { key: 'permit', label: '要先申請' },
  { key: 'deposit', label: '要付保證金' },
  { key: 'lift', label: '電梯要保護' },
]

const handoverOptions: IntakeOption[] = [
  { key: 'have', label: '已經交屋' },
  { key: 'living', label: '現在住在裡面' },
]

const moveInOptions: IntakeOption[] = [
  { key: 'newYear', label: '過年前' },
  { key: 'flexible', label: '不急' },
]

const deciderOptions: IntakeOption[] = [
  { key: 'self', label: '自己' },
  { key: 'couple', label: '夫妻一起' },
  { key: 'parents', label: '爸媽' },
]

const none = (label: string): IntakeOption => ({ key: noneOfThese, label })

export const budgetChoices = ['100 萬以內', '100-150 萬', '150-200 萬', '200-300 萬', '300 萬以上']

const questions: MeetingQuestion[] = [
  { key: 'household', topic: '家裡的人', ask: '幾個人住？', kind: 'people', options: [], notePlaceholder: '例：老大國小、老二 3 歲' },
  { key: 'elderCare', topic: '家裡的人', ask: '長輩要注意什麼？', kind: 'choice', options: [...elderCareOptions, none('沒有')], notePlaceholder: '例：晚上常起來上廁所' },
  { key: 'childCare', topic: '家裡的人', ask: '小孩要注意什麼？', kind: 'choice', options: [...childCareOptions, none('沒有')], notePlaceholder: '例：兄妹以後要分房' },
  { key: 'pets', topic: '家裡的人', ask: '有養寵物嗎？', kind: 'choice', options: [none('沒有'), ...petOptions], notePlaceholder: '例：貓會抓沙發' },
  { key: 'budget', topic: '預算和時間', ask: '裝潢預算大概多少？', kind: 'budget', options: [{ key: 'unsure', label: '還沒想好' }], notePlaceholder: '例：含家電' },
  { key: 'handover', topic: '預算和時間', ask: '什麼時候交屋？', kind: 'date', options: handoverOptions, single: true, notePlaceholder: '例：可能會晚一個月' },
  { key: 'moveIn', topic: '預算和時間', ask: '什麼時候要搬進去？', kind: 'date', options: moveInOptions, single: true, notePlaceholder: '例：租約到六月底' },
  { key: 'house', topic: '房子', ask: '房子是哪一種？', kind: 'choice', options: houseOptions, single: true, notePlaceholder: '例：屋齡 30 年' },
  { key: 'area', topic: '房子', ask: '室內大概幾坪？', kind: 'area', options: [] },
  { key: 'problems', topic: '房子', ask: '現在有什麼問題？', kind: 'choice', options: [...problemOptions, none('沒有')], notePlaceholder: '例：主浴天花板漏水' },
  { key: 'building', topic: '房子', ask: '大樓有什麼規定？', kind: 'choice', options: [...buildingOptions, none('沒有')], notePlaceholder: '例：下午五點後不能敲打' },
  { key: 'spaces', topic: '想怎麼改', ask: '想改哪些地方？', kind: 'choice', options: spaceOptions, notePlaceholder: '例：廚房要中島，主臥要更衣室' },
  { key: 'keep', topic: '想怎麼改', ask: '有什麼要留下來？', kind: 'choice', options: [...keepOptions, none('都不留')], notePlaceholder: '例：阿嬤的五斗櫃' },
  { key: 'cooking', topic: '想怎麼改', ask: '多常在家煮？', kind: 'choice', options: cookingOptions, single: true, notePlaceholder: '例：常大火快炒' },
  { key: 'storage', topic: '想怎麼改', ask: '東西多嗎？怎麼收？', kind: 'choice', options: storageOptions, notePlaceholder: '例：鞋子 60 雙' },
  { key: 'workHome', topic: '想怎麼改', ask: '會在家工作嗎？', kind: 'choice', options: workHomeOptions, single: true, notePlaceholder: '例：兩個人同時開會' },
  { key: 'stylesLiked', topic: '喜歡的樣子', ask: '喜歡什麼風格？', kind: 'choice', options: styleOptions, notePlaceholder: '例：木頭色，不要太暗' },
  { key: 'stylesDisliked', topic: '喜歡的樣子', ask: '不喜歡什麼？', kind: 'choice', options: styleOptions, notePlaceholder: '例：不要亮面的櫃子' },
  { key: 'decider', topic: '其他', ask: '最後誰決定？', kind: 'choice', options: deciderOptions, notePlaceholder: '例：預算要問爸爸' },
]

export function blankAnswer(key: string): FirstMeetingAnswer {
  return { key, picked: [], value: '', note: '', skipped: false }
}

export function questionId(key: string): string {
  return `ask-${key}`
}

export function hasAnswer(answer: FirstMeetingAnswer | undefined): answer is FirstMeetingAnswer {
  return answer !== undefined && !answer.skipped && (answer.picked.length > 0 || answer.value !== '' || answer.note.trim() !== '')
}

export function answersByKey(answers: FirstMeetingAnswer[]): MeetingAnswers {
  return Object.fromEntries(answers.map((answer) => [answer.key, answer]))
}

export function peopleOf(answer: FirstMeetingAnswer | undefined): Record<'adults' | 'children' | 'elders', number> {
  const count = (key: string) => Number(answer?.picked.find((pick) => pick.startsWith(`${key}:`))?.split(':')[1] ?? 0)
  return { adults: count('adults'), children: count('children'), elders: count('elders') }
}

export function withPeople(answer: FirstMeetingAnswer, key: string, count: number): FirstMeetingAnswer {
  const others = answer.picked.filter((pick) => !pick.startsWith(`${key}:`))
  return { ...answer, picked: count > 0 ? [...others, `${key}:${count}`] : others }
}

export function toggledPick(question: MeetingQuestion, answer: FirstMeetingAnswer, key: string): FirstMeetingAnswer {
  if (answer.picked.includes(key)) {
    return { ...answer, picked: answer.picked.filter((pick) => pick !== key) }
  }
  const alone = question.single || key === noneOfThese
  return { ...answer, picked: alone ? [key] : [...answer.picked.filter((pick) => pick !== noneOfThese), key] }
}

export function intakeAnswers(intake: FirstMeetingIntake | null): MeetingAnswers {
  if (!intake) {
    return {}
  }
  const { lifestyle } = intake
  const answers = [
    { ...blankAnswer('household'), picked: householdOptions.filter(({ key }) => lifestyle[key] > 0).map(({ key }) => `${key}:${lifestyle[key]}`) },
    { ...blankAnswer('pets'), picked: lifestyle.pets },
    { ...blankAnswer('house'), picked: intake.houseType ? [intake.houseType] : [] },
    { ...blankAnswer('spaces'), note: intake.spaces.slice(0, maxMeetingNote) },
    { ...blankAnswer('keep'), picked: lifestyle.keepItems, note: lifestyle.keepNote },
    { ...blankAnswer('cooking'), picked: lifestyle.cooking ? [lifestyle.cooking] : [] },
    { ...blankAnswer('storage'), picked: lifestyle.storage },
    { ...blankAnswer('stylesLiked'), picked: lifestyle.stylesLiked, note: lifestyle.styleNote },
    { ...blankAnswer('stylesDisliked'), picked: lifestyle.stylesDisliked },
  ]
  return answersByKey(answers.filter(hasAnswer))
}

export function intakeWithout(intake: FirstMeetingIntake | null, answers: MeetingAnswers): Pick<FirstMeetingIntake, 'spaces' | 'lifestyle'> {
  const { spaces, lifestyle } = intake ?? { spaces: '', lifestyle: emptyLifestyle }
  const keep = <T>(key: string, value: T, blank: T): T => (hasAnswer(answers[key]) ? blank : value)
  return {
    spaces: keep('spaces', spaces, ''),
    lifestyle: {
      ...keep('household', lifestyle, { ...lifestyle, adults: 0, children: 0, elders: 0 }),
      pets: keep('pets', lifestyle.pets, []),
      cooking: keep('cooking', lifestyle.cooking, ''),
      storage: keep('storage', lifestyle.storage, []),
      keepItems: keep('keep', lifestyle.keepItems, []),
      keepNote: keep('keep', lifestyle.keepNote, ''),
      stylesLiked: keep('stylesLiked', lifestyle.stylesLiked, []),
      styleNote: keep('stylesLiked', lifestyle.styleNote, ''),
      stylesDisliked: keep('stylesDisliked', lifestyle.stylesDisliked, []),
    },
  }
}

export function ownQuestion({ id, text }: FirstMeetingQuestion): MeetingQuestion {
  return { key: `own:${id}`, topic: '自己加的', ask: text, kind: 'text', options: [], ownId: id }
}

export function meetingQuestions(meeting: Pick<FirstMeeting, 'ownQuestions' | 'intake' | 'needs'>, answers: MeetingAnswers): MeetingQuestion[] {
  const people = peopleOf(hasAnswer(answers.household) ? answers.household : intakeAnswers(meeting.intake).household)
  const livesHere = (label: string) => meeting.needs.some(({ priority, text }) => priority === 'fact' && text.includes(label))
  const relevant: Record<string, boolean> = {
    elderCare: people.elders > 0 || livesHere('長輩') || hasAnswer(answers.elderCare),
    childCare: people.children > 0 || livesHere('小孩') || hasAnswer(answers.childCare),
  }
  return [...questions.filter(({ key }) => relevant[key] ?? true), ...meeting.ownQuestions.map(ownQuestion)]
}

export function pickedLabels(question: Pick<MeetingQuestion, 'options'>, answer: FirstMeetingAnswer): string[] {
  return question.options.filter(({ key }) => answer.picked.includes(key)).map(({ label }) => label)
}

export function readArea(value: string): number | null {
  const area = Number(value.normalize('NFKC').replace(/坪|約|大概|\s/g, ''))
  return Number.isFinite(area) && area >= 0 && area < 10000 ? area : null
}

function valueText(kind: QuestionKind, value: string): string {
  if (!value) {
    return ''
  }
  if (kind === 'date') {
    return formatPlanDay(value)
  }
  if (kind === 'area') {
    return readArea(value) === null ? value : `${readArea(value)} 坪`
  }
  return /^[\d.\-~－～]+$/.test(value) ? `${value} 萬` : value
}

export function answerText(question: MeetingQuestion, answer: FirstMeetingAnswer): string {
  const people = question.kind === 'people' ? peopleOf(answer) : null
  const picked = people ? householdOptions.filter(({ key }) => people[key] > 0).map(({ key, label }) => `${label} ${people[key]} 位`) : pickedLabels(question, answer)
  return [picked.join('、'), valueText(question.kind, answer.value), answer.note.trim()].filter(Boolean).join('；')
}

const aboutNeeds: Record<string, RegExp> = {
  household: /位同住/,
  pets: /[貓狗]|寵物/,
  cooking: /下廚|煮飯|煮菜|開伙/,
  workHome: /在家(工作|上班)/,
  building: /大樓規定|管委會/,
  moveIn: /搬進去|搬家/,
  handover: /現在住在裡面/,
  stylesLiked: /喜歡的風格/,
  stylesDisliked: /不要的風格|不喜歡/,
  storage: /收納/,
  keep: /保留|沿用/,
  elderCare: /長輩|扶手|門檻/,
  childCare: /圓角|書桌|玩具/,
}

const oneNeedAnswersIt = ['household', 'pets', 'cooking', 'workHome', 'building', 'moveIn', 'handover', 'stylesLiked', 'stylesDisliked']

function needsAbout(key: string, needs: Need[]): string {
  const about = key === 'problems' ? (text: string) => usualPriority(text) === 'must' : (text: string) => aboutNeeds[key]?.test(text) ?? false
  return needs
    .filter(({ text }) => about(text))
    .map(({ space, text }) => (space === '全室' || text.includes(space) ? text : `${space} ${text}`))
    .join('、')
}

function monthText(month: string): string {
  const [year, number] = month.split('-').map(Number)
  return `希望 ${year} 年 ${number} 月完工`
}

function onCase(key: string, { case: facts, intake }: FirstMeeting): string {
  switch (key) {
    case 'budget':
      return facts.budget > 0 ? (intake?.budgetText && intake.budget === facts.budget ? intakeBudgetText(intake).replace('預算：', '') : formatBudget(facts.budget)) : ''
    case 'area':
      return facts.areaPing > 0 ? `${facts.areaPing} 坪` : ''
    case 'handover':
      return facts.startOn && `預計 ${formatPlanDay(facts.startOn)} 開工`
    case 'moveIn':
      return facts.finishOn && `預計 ${formatPlanDay(facts.finishOn)} 完工`
    case 'building':
      return facts.siteRules
    default:
      return ''
  }
}

function onIntake(question: MeetingQuestion, { intake }: FirstMeeting): string {
  if (question.key === 'budget') {
    return intake?.budgetText ?? ''
  }
  if (question.key === 'moveIn') {
    return intake?.finishBy ? monthText(intake.finishBy) : ''
  }
  const answer = intakeAnswers(intake)[question.key]
  return answer ? answerText(question, answer) : ''
}

export type KnownAnswer = { text: string; source: string; settled: boolean }

export function knownAnswer(question: MeetingQuestion, meeting: FirstMeeting): KnownAnswer | null {
  const { key } = question
  const found = [
    { text: onCase(key, meeting), source: '案件資料', settled: true },
    { text: onIntake(question, meeting), source: '需求調查', settled: key !== 'budget' },
    { text: needsAbout(key, meeting.needs), source: '需求清單', settled: oneNeedAnswersIt.includes(key) },
  ]
  return found.find(({ text }) => text !== '') ?? null
}

export function startingAnswer(question: MeetingQuestion, meeting: FirstMeeting, answers: MeetingAnswers): FirstMeetingAnswer {
  return answers[question.key] ?? intakeAnswers(meeting.intake)[question.key] ?? blankAnswer(question.key)
}

export function isSettled(question: MeetingQuestion, meeting: FirstMeeting, answers: MeetingAnswers): boolean {
  const answer = answers[question.key]
  return Boolean(answer?.skipped) || hasAnswer(answer) || knownAnswer(question, meeting)?.settled === true
}

export function budgetAmount(answer: FirstMeetingAnswer | undefined): number {
  return hasAnswer(answer) ? (readIntakeBudget(answer.value)?.budget ?? 0) : 0
}
