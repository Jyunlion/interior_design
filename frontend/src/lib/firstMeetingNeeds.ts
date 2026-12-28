import type { FirstMeeting, FirstMeetingAnswer, FirstMeetingFields, NeedInput, NeedPriority } from '../api/types.ts'
import { wholeHome } from './clientList.ts'
import {
  answerText, budgetAmount, buildingOptions, childCareOptions, elderCareOptions, hasAnswer, intakeWithout, noneOfThese, type MeetingAnswers, meetingQuestions, ownQuestion, peopleOf, pickedLabels, problemOptions, readArea,
  spaceOptions, workHomeOptions,
} from './firstMeeting.ts'
import { formatBudget } from './intakeBudget.ts'
import { emptyLifestyle, type IntakeOption } from './intakeLifestyle.ts'
import { knownSpaces, lifestyleNeeds, needFrom, needSuggestions, notListed, placed, sentences } from './needSuggestions.ts'
import { foldNeed, usualPriority } from './needs.ts'
import { formatPlanDay } from './plannedDates.ts'

const careSpaces: Record<string, string> = { rail: '浴室', slip: '浴室', desk: '小孩房' }
const comfortProblems = ['dark', 'noise', 'sockets']
const movingTexts: Record<string, string> = { newYear: '想在過年前搬進去', flexible: '不急著搬進去' }
const oneAnswerTopics = ['adults', 'children', 'elders', 'cooking', 'stylesLiked', 'stylesDisliked', 'workHome', 'building', 'moveIn', 'handover']

export type MeetingConflict = { what: string; listed: string; asked: string }

export type MeetingFill = { field: keyof FirstMeetingFields; label: string; text: string; value: number | string }

export type KeptAnswer = { ask: string; text: string }

export type MeetingOutcome = { needs: NeedInput[]; fills: MeetingFill[]; conflicts: MeetingConflict[]; kept: KeptAnswer[] }

function topicOf(sourceKey: string): string {
  return /^(?:intake|meeting):([^=]+)/.exec(sourceKey)?.[1] ?? ''
}

function withAnswerInKey(need: NeedInput): NeedInput {
  return oneAnswerTopics.includes(topicOf(need.sourceKey)) ? { ...need, sourceKey: `${need.sourceKey}=${need.text}`.slice(0, 200) } : need
}

export function styleNeeds(stylesLiked: string[], stylesDisliked: string[]): NeedInput[] {
  return lifestyleNeeds({ ...emptyLifestyle, stylesLiked, stylesDisliked }, 'meeting').map(withAnswerInKey)
}

export function styleQuestionOf({ sourceKey }: Pick<NeedInput, 'sourceKey'>): 'stylesLiked' | 'stylesDisliked' | null {
  const topic = topicOf(sourceKey)
  return topic === 'stylesLiked' || topic === 'stylesDisliked' ? topic : null
}

function pickedNeeds(answer: FirstMeetingAnswer | undefined, options: IntakeOption[], need: (option: IntakeOption) => NeedInput): NeedInput[] {
  return hasAnswer(answer) ? options.filter(({ key, label }) => answer.picked.includes(key) && !answer.note.includes(label)).map(need) : []
}

function meetingNeeds(meeting: FirstMeeting, answers: MeetingAnswers): NeedInput[] {
  const spaces = knownSpaces(meeting.rooms)
  const given = (key: string) => (hasAnswer(answers[key]) ? answers[key] : undefined)
  const picked = (key: string) => given(key)?.picked.filter((pick) => pick !== 'none') ?? []
  const written = (key: string, priority: (text: string) => NeedPriority, home = wholeHome) =>
    sentences(given(key)?.note ?? '').map((sentence) => {
      const { space, text } = placed(sentence, spaces)
      return needFrom('meeting', `${key}:note:${sentence}`, space === wholeHome ? home : space, text, priority(sentence))
    })
  const fact = (): NeedPriority => 'fact'
  const people = peopleOf(given('household'))
  const building = given('building')
  const buildingRules = building ? [...pickedLabels({ options: buildingOptions }, building), building.note.trim()].filter(Boolean).join('、') : ''
  const working = workHomeOptions.find(({ key }) => key !== 'never' && picked('workHome').includes(key))

  const moving = movingTexts[picked('moveIn')[0]]

  return [
    ...(people.adults > 0 ? [needFrom('meeting', 'adults', wholeHome, `大人 ${people.adults} 位同住`, 'fact')] : []),
    ...lifestyleNeeds(
      {
        ...emptyLifestyle,
        ...people,
        pets: picked('pets'),
        cooking: picked('cooking')[0] ?? '',
        storage: picked('storage'),
        keepItems: picked('keep'),
        keepNote: given('keep')?.note ?? '',
        stylesLiked: picked('stylesLiked'),
        stylesDisliked: picked('stylesDisliked'),
      },
      'meeting',
    ),
    ...written('household', fact),
    ...pickedNeeds(answers.elderCare, elderCareOptions, ({ key, label }) => needFrom('meeting', `elderCare:${key}`, careSpaces[key] ?? wholeHome, `長輩：${label}`, 'must')),
    ...written('elderCare', () => 'must'),
    ...pickedNeeds(answers.childCare, childCareOptions, ({ key, label }) => needFrom('meeting', `childCare:${key}`, careSpaces[key] ?? wholeHome, `小孩：${label}`, 'want')),
    ...written('childCare', () => 'want'),
    ...written('pets', fact),
    ...pickedNeeds(answers.problems, problemOptions, ({ key, label }) => needFrom('meeting', `problems:${key}`, wholeHome, `${label}，要處理`, comfortProblems.includes(key) ? 'want' : 'must')),
    ...written('problems', () => 'must'),
    ...(buildingRules ? [needFrom('meeting', 'building', wholeHome, `大樓規定：${buildingRules}`, 'fact')] : []),
    ...pickedNeeds(answers.spaces, spaceOptions, ({ key, label }) => needFrom('meeting', `spaces:${key}`, label, '要重新規劃', 'want')),
    ...written('spaces', usualPriority),
    ...written('cooking', fact, '廚房'),
    ...written('storage', () => 'want'),
    ...(working ? [needFrom('meeting', 'workHome', wholeHome, `${working.label}在家工作`, 'fact')] : []),
    ...written('workHome', () => 'want'),
    ...(moving ? [needFrom('meeting', 'moveIn', wholeHome, moving, 'fact')] : []),
    ...written('moveIn', fact),
    ...(picked('handover').includes('living') ? [needFrom('meeting', 'handover', wholeHome, '現在住在裡面', 'fact')] : []),
    ...written('stylesLiked', () => 'want'),
    ...written('stylesDisliked', () => 'must'),
  ].map(withAnswerInKey)
}

function ownNeeds(meeting: FirstMeeting, answers: MeetingAnswers): NeedInput[] {
  const spaces = knownSpaces(meeting.rooms)
  return meeting.ownQuestions.map(ownQuestion).flatMap(({ key, ask }) => {
    const answer = answers[key]
    if (!hasAnswer(answer)) {
      return []
    }
    const note = answer.note.trim()
    return [needFrom('meeting', `${key}=${note}`, placed(note, spaces).space, `${ask.replace(/[？?。]+$/, '')}：${note}`, usualPriority(note))]
  })
}

export function startsUnpicked({ sourceKey }: Pick<NeedInput, 'sourceKey'>, declined: string[]): boolean {
  return sourceKey.startsWith('meeting:own:') || declined.includes(sourceKey)
}

function caseFills(meeting: FirstMeeting, answers: MeetingAnswers, today: string): { fills: MeetingFill[]; conflicts: MeetingConflict[] } {
  const given = (key: string) => (hasAnswer(answers[key]) ? answers[key].value : '')
  const { case: facts } = meeting
  const handover = given('handover')
  const budget = budgetAmount(answers.budget)
  const area = readArea(given('area')) ?? 0
  const day = (value: string) => value && formatPlanDay(value)
  const found: (MeetingFill & { onCase: string })[] = [
    { field: 'budget', label: '預算', value: budget, text: formatBudget(budget), onCase: formatBudget(facts.budget) },
    { field: 'areaPing', label: '坪數', value: area, text: `${area} 坪`, onCase: facts.areaPing > 0 ? `${facts.areaPing} 坪` : '' },
    { field: 'startOn', label: '預計開工', value: handover > today ? handover : '', text: day(handover), onCase: day(facts.startOn) },
    { field: 'finishOn', label: '預計完工', value: given('moveIn'), text: day(given('moveIn')), onCase: day(facts.finishOn) },
  ]
  const asked = found.filter(({ value }) => Boolean(value))
  return {
    fills: asked.filter(({ onCase }) => !onCase).map(({ field, label, text, value }) => ({ field, label, text, value })),
    conflicts: asked.filter(({ onCase, text }) => onCase && onCase !== text).map(({ label, onCase, text }) => ({ what: label, listed: `案件寫 ${onCase}`, asked: text })),
  }
}

function answerParts(answer: FirstMeetingAnswer): FirstMeetingAnswer[] {
  const nothing = { ...answer, picked: [], value: '', note: '' }
  return [...answer.picked.filter((pick) => pick !== noneOfThese).map((pick) => ({ ...nothing, picked: [pick] })), { ...nothing, value: answer.value }, { ...nothing, note: answer.note }].filter(hasAnswer)
}

function keptAnswers(meeting: FirstMeeting, answers: MeetingAnswers, today: string): KeptAnswer[] {
  const blankCase = { ...meeting, case: { ...meeting.case, budget: 0, areaPing: 0, startOn: '', finishOn: '' } }
  const goesOn = (part: MeetingAnswers) => meetingNeeds(meeting, part).length + ownNeeds(meeting, part).length + caseFills(blankCase, part, today).fills.length > 0
  return meetingQuestions(meeting, answers).flatMap((question) => {
    const answer = answers[question.key]
    const kept = hasAnswer(answer) ? answerParts(answer).filter((part) => !goesOn({ [question.key]: part })) : []
    const text = kept.map((part) => answerText(question, part)).filter(Boolean).join('、')
    return text ? [{ ask: question.ask, text }] : []
  })
}

export function meetingOutcome(meeting: FirstMeeting, answers: MeetingAnswers, today: string): MeetingOutcome {
  const intake = intakeWithout(meeting.intake, answers)
  const relevant = meetingQuestions(meeting, answers).map(({ key }) => key)
  const asked = Object.fromEntries(Object.entries(answers).filter(([key]) => relevant.includes(key)))
  const needs: NeedInput[] = []
  const conflicts: MeetingConflict[] = []
  for (const need of notListed([...meetingNeeds(meeting, asked), ...ownNeeds(meeting, asked)], meeting.needs)) {
    const topic = topicOf(need.sourceKey)
    const listed = oneAnswerTopics.includes(topic) || topic.startsWith('own:') ? meeting.needs.filter((other) => topicOf(other.sourceKey) === topic && foldNeed(other) !== foldNeed(need)) : []
    if (listed.length > 0) {
      conflicts.push({ what: '需求', listed: `清單寫「${listed.map(({ text }) => text).join('、')}」`, asked: need.text })
    } else {
      needs.push(need)
    }
  }
  const survey = needSuggestions({ needs: meeting.needs, rooms: meeting.rooms, intake })
  const { fills, conflicts: onCase } = caseFills(meeting, asked, today)
  return { needs: notListed([...needs, ...survey], []), fills, conflicts: [...onCase, ...conflicts], kept: keptAnswers(meeting, asked, today) }
}

export type ReviewChoices = { flipped: string[]; priorities: Record<string, NeedPriority>; dates: Partial<Record<keyof FirstMeetingFields, string>> }

export const noChoices: ReviewChoices = { flipped: [], priorities: {}, dates: {} }

export function pickedNeedsOf(needs: NeedInput[], declined: string[], { flipped, priorities }: ReviewChoices): { picked: NeedInput[]; left: NeedInput[] } {
  const isPicked = (need: NeedInput) => startsUnpicked(need, declined) === flipped.includes(need.sourceKey)
  return {
    picked: needs.filter(isPicked).map((need) => ({ ...need, priority: priorities[need.sourceKey] ?? need.priority })),
    left: needs.filter((need) => !isPicked(need)),
  }
}

export function pickedFillsOf(fills: MeetingFill[], { flipped, dates }: ReviewChoices): MeetingFill[] {
  return fills.filter(({ field }) => !flipped.includes(field)).map((fill) => ({ ...fill, value: dates[fill.field] ?? fill.value }))
}
