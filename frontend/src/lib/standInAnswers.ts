import type { CaseSummary, StandInAnswer } from '../api/types.ts'
import { formatDay } from './dateText.ts'

const usefulFirst = ['yes', 'other_dates', 'no']

export function standInAnswersFirst({ standInAnswers = [] }: CaseSummary): StandInAnswer[] {
  return [...standInAnswers].sort((a, b) => a.startsOn.localeCompare(b.startsOn) || usefulFirst.indexOf(a.answer) - usefulFirst.indexOf(b.answer))
}

export function standInAnswersDay(summary: CaseSummary, today: string): string | undefined {
  const day = standInAnswersFirst(summary)[0]?.startsOn
  return day && day < today ? today : day
}

function answerText({ answer, answerStartsOn = '' }: StandInAnswer): string {
  switch (answer) {
    case 'yes':
      return '可以來'
    case 'no':
      return '不能來'
    case 'other_dates':
      return `可以，要改到 ${formatDay(answerStartsOn)}`
  }
}

export function standInAnswersText(answers: StandInAnswer[]): string {
  const [first] = answers
  return `${first.trade} ${formatDay(first.startsOn)}：${first.crewName}${answerText(first)}${answers.length > 1 ? `（共 ${answers.length} 位回覆）` : ''}`
}
