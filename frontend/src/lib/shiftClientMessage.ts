import type { Case, CaseClientTodo, CrewAssignment, OpenDecision } from '../api/types.ts'
import { clientGreeting } from './clientMessages.ts'
import { finishMoveText } from './finishNotice.ts'
import { formatDay } from './schedule.ts'
import { scheduleBeyondFinish } from './scheduleChart.ts'
import { selectionTitle } from './selections.ts'
import type { ShiftNotice } from './shiftNotices.ts'

type NewsCase = Pick<Case, 'name' | 'clientName' | 'workCalendar' | 'finishOn'>

export type ShiftNews = {
  caseData: NewsCase
  notice: Pick<ShiftNotice, 'finishChange' | 'appointments' | 'reason'>
  assignments: Pick<CrewAssignment, 'trade' | 'startsOn' | 'endsOn' | 'doneAt'>[]
  todos: Pick<CaseClientTodo, 'kind' | 'decisions'>[]
  today: string
}

function finishLine({ caseData, notice: { finishChange }, assignments, today }: ShiftNews): string {
  if (finishChange) {
    return `預計完工${finishMoveText(caseData, finishChange)}。`
  }
  if (!caseData.finishOn) {
    return ''
  }
  const endsOn = scheduleBeyondFinish(assignments.filter(({ doneAt }) => !doneAt), caseData.finishOn, today)
  const planned = formatDay(caseData.finishOn)
  return endsOn ? `目前排到 ${formatDay(endsOn)}，比預計完工日 ${planned}晚，完工日我確認後再跟您說。` : `預計完工日不變，還是 ${planned}。`
}

function choiceLine({ by, ...place }: OpenDecision, today: string): string {
  const name = selectionTitle(place)
  return by < today ? `「${name}」要先訂貨，麻煩您先選好。` : `麻煩您在 ${formatDay(by)}前選好「${name}」，才來得及訂貨。`
}

function yourPart({ notice: { appointments }, todos, today }: ShiftNews): string[] {
  const visits = appointments.map(({ startsOn, startsAt, title }) => `原本約 ${[formatDay(startsOn), startsAt].filter(Boolean).join(' ')} 的「${title}」要改時間，我再跟您約。`)
  const decision = todos.find(({ kind }) => kind === 'selections')?.decisions?.find(({ by }) => by)
  const choice = decision ? [choiceLine(decision, today)] : []
  const asks = [...visits, ...choice]
  return asks.length > 0 ? asks : ['您這邊不用另外做什麼。']
}

export function shiftClientMessage(news: ShiftNews): string {
  const { caseData, notice } = news
  const reason = (notice.finishChange?.reason || notice.reason || '').trim()
  return [`${clientGreeting(caseData)}，「${caseData.name}」的工班日期有調整${reason ? `：${reason}` : ''}。`, finishLine(news), ...yourPart(news), '新的日期都在這裡：'].filter(Boolean).join('\n')
}

export function clientRowText({ finishChange, late }: Pick<ShiftNotice, 'finishChange' | 'late'>): string {
  if (finishChange) {
    return `預計完工改到 ${formatDay(finishChange.toOn)}`
  }
  if (late === undefined) {
    return '可以順便說一聲'
  }
  return late ? '完工日可能會晚，先說一聲比較好' : '完工日不變，可以順便說一聲'
}
