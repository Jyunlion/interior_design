import type { AgendaLine, AgendaLineInput, AgendaOption, AgendaOutcome, FinalKind, MeetingAgenda, ReadinessGap } from '../api/types.ts'
import { agendaRecordPath, viaAgendaPath } from './agendaPath.ts'
import { appointmentWhen } from './appointments.ts'
import { isAvoided } from './needs.ts'
import { finalKindNames, neededText, recordScreen, gapScreen } from './finalDesign.ts'
import { formatDay } from './dateText.ts'
import { listPath, caseFormPath } from './casePlaces.ts'
import { appointmentDayLabel } from './appointmentDays.ts'
import { leftOpenText } from './leftOpen.ts'
import { clientRequestSourceName, questionTabs } from './clientRequestNames.ts'

export const agendaTitleLimit = 200
export const agendaDecisionLimit = 300

export function agendaBackPath(params: URLSearchParams, caseId: number): string {
  return params.get('from') === 'home' ? '/' : `/cases/${caseId}?tab=meetings`
}

export function agendaEdit({ key, title, outcome, decision }: AgendaLine, change: Partial<AgendaLineInput> = {}): AgendaLineInput {
  return { key, title, outcome, decision, move: '', ...change }
}

export function withTyped(line: AgendaLine, decision: string): AgendaLine {
  return { ...line, decision, outcome: line.outcome || (decision.trim() ? 'talked' : '') }
}

export function isWritten(line: Pick<AgendaLine, 'decision'>): boolean {
  return line.decision.trim() !== ''
}

export function isDiscussed(line: AgendaLine): boolean {
  return line.outcome !== '' || isWritten(line)
}

export function withOutcome(line: AgendaLine, outcome: AgendaOutcome): AgendaLine {
  const undone = line.outcome === outcome && !isWritten(line) && !line.inPersonAt
  return { ...line, outcome: undone ? '' : outcome }
}

export function chosenOption(line: AgendaLine): AgendaOption | undefined {
  return line.inPersonAt ? line.options?.find(({ chosen }) => chosen) : undefined
}

export function choosable(line: AgendaLine): boolean {
  const options = line.options ?? []
  return line.inPersonAt ? Boolean(line.inPersonUndo) : options.length > 0 && !options.some(({ chosen }) => chosen)
}

export function lineResult(line: AgendaLine): string {
  const said = [chosenOption(line)?.spec, line.decision.trim()].filter(Boolean).join('，')
  return line.outcome === 'later' ? ['下次再談', said].filter(Boolean).join('：') : said || '談過了，還沒有決定'
}

export type AgendaView = 'pick' | 'record'

export function askedAgendaView(params: URLSearchParams): AgendaView | null {
  const asked = params.get('view')
  return asked === 'pick' || asked === 'record' ? asked : null
}

export function firstAgendaView(lines: AgendaLine[]): AgendaView {
  return lines.some((line) => line.picked && isDiscussed(line)) ? 'record' : 'pick'
}

const agendaGroupLabels = {
  asked: '業主問的、想調整的',
  unfinished: '上次沒談完的',
  intake: '需求調查要追問的',
  selections: '還沒選定的建材',
  prices: '選材價差',
  documents: '報價、圖面與簽名',
  lists: '清單與尺寸',
  needs: '還沒安排的需求',
  talked: '上次談過，還沒定案',
  own: '自己加的',
} as const

type AgendaGroupKey = keyof typeof agendaGroupLabels

export type AgendaGroup = { key: AgendaGroupKey; label: string; lines: AgendaLine[] }

function groupOf(line: AgendaLine): AgendaGroupKey {
  if (line.talked) {
    return 'talked'
  }
  return line.deferred ? 'unfinished' : kindGroupOf(line)
}

function kindGroupOf(line: AgendaLine): AgendaGroupKey {
  switch (line.kind) {
    case 'request':
      return 'asked'
    case 'promise':
      return 'unfinished'
    case 'intake':
      return 'intake'
    case 'selections':
      return line.gap?.kind === 'selection_price' ? 'prices' : 'selections'
    case 'needs':
    case 'outlets':
    case 'cabinets':
    case 'lights':
    case 'doors':
    case 'aircons':
    case 'sizes':
      return 'lists'
    case 'need':
      return 'needs'
    case 'own':
      return 'own'
    default:
      return 'documents'
  }
}

export function agendaGroups(lines: AgendaLine[]): AgendaGroup[] {
  const keys = Object.keys(agendaGroupLabels) as AgendaGroupKey[]
  return keys.map((key) => ({ key, label: agendaGroupLabels[key], lines: lines.filter((line) => groupOf(line) === key) })).filter((group) => group.lines.length > 0)
}

const talkLabels: Partial<Record<AgendaGroupKey, string>> = { selections: '建材', needs: '需求', intake: '需求調查' }

export function talkGroups(lines: AgendaLine[]): AgendaGroup[] {
  const keys = [...new Set(lines.map(kindGroupOf))]
  return keys.map((key) => ({ key, label: talkLabels[key] ?? agendaGroupLabels[key], lines: lines.filter((line) => kindGroupOf(line) === key) }))
}

const signedKinds: ReadinessGap['kind'][] = ['drawing', 'change_order']

function gapStatus(gap: ReadinessGap): string {
  switch (gap.kind) {
    case 'selections':
      return gap.sent ? '業主還沒選' : '還沒傳給業主'
    case 'selection_options':
      return '業主都不喜歡，要看新選項'
    case 'selection_price':
      return gap.beforeSigning ? '價差還沒放進報價' : '價差還沒做成變更單'
    case 'sizes':
      return '業主還沒填'
    case 'proposal':
      return gap.asked ? '業主請你修改' : gap.sent ? '業主還沒選方案' : '還沒傳給業主'
    case 'sizes_changed':
      return '業主改了尺寸'
    case 'needs_review':
    case 'outlets_review':
    case 'cabinets_review':
    case 'lights_review':
    case 'doors_review':
    case 'aircons_review':
      return `業主補充或寫了備註 ${gap.count ?? 0} 項`
    default:
      if (gap.leftOpen) {
        return leftOpenText(gap.undecided ?? 0)
      }
      if (gap.edited) {
        return '有修改還沒傳給業主'
      }
      if (gap.asked) {
        return '業主請你修改'
      }
      return gap.sent ? `業主還沒${signedKinds.includes(gap.kind) ? '簽' : '確認'}` : '還沒傳給業主'
  }
}

function lineStatus(line: AgendaLine): string {
  if (line.inPersonAt) {
    return '當面選定'
  }
  if (line.closed) {
    return '已經更新好了'
  }
  if (line.gap) {
    return gapStatus(line.gap)
  }
  switch (line.kind) {
    case 'request':
      return line.source ? `業主問${clientRequestSourceName({ sourceKind: line.source })}` : '業主提問或調整'
    case 'need':
      return isAvoided({ text: line.title.slice(line.title.indexOf(' ') + 1), priority: 'must' }) ? '業主不要，還沒避開' : '「一定要」，還沒安排'
    case 'design_agreement':
      return '業主還沒簽'
    case 'intake':
      return '問卷要追問'
    case 'promise':
      return '上次會議紀錄留下的'
    default:
      return ''
  }
}

function detailParts(line: AgendaLine, today: string) {
  const due = line.dueOn && (line.kind === 'design_agreement' ? `有效至 ${formatDay(line.dueOn)}` : `${formatDay(line.dueOn)}前要決定`)
  const before = (line.deferred || line.talked) && [line.talked ? '上次談過' : '上次說下次再談', line.lastNote].filter(Boolean).join('：')
  return { before, status: lineStatus(line), crew: line.crew && neededText(line.crew, today), due }
}

type DetailPart = keyof ReturnType<typeof detailParts>

function joinedParts(line: AgendaLine, today: string, shown: DetailPart[]): string {
  const parts = detailParts(line, today)
  return shown.map((part) => parts[part]).filter(Boolean).join('・')
}

const allParts: DetailPart[] = ['before', 'status', 'crew', 'due']

export function lineDetail(line: AgendaLine, today: string): string {
  return joinedParts(line, today, allParts)
}

export function pickReason(line: AgendaLine, today: string): { reason: string; rest: string } {
  const because: DetailPart = line.deferred ? 'before' : line.kind === 'request' || line.kind === 'intake' ? 'status' : 'due'
  return { reason: joinedParts(line, today, [because]), rest: joinedParts(line, today, allParts.filter((part) => part !== because)) }
}

export function lineInShort(line: AgendaLine, today: string): string {
  const count = line.options?.length ?? 0
  const due = line.dueOn && line.kind !== 'design_agreement' && `${formatDay(line.dueOn)}前要決定`
  return count > 0 ? [`${count} 款`, due].filter(Boolean).join('・') : lineDetail({ ...line, crew: null }, today)
}

function intakeScreen(caseId: number, key: string): { to: string; label: string } | null {
  switch (key) {
    case 'intake:house':
      return null
    case 'intake:finish':
      return { to: caseFormPath(caseId, 'dates', agendaRecordPath(caseId)), label: '去案件資料' }
    case 'intake:budget':
      return { to: `/cases/${caseId}/edit?return=${encodeURIComponent(agendaRecordPath(caseId))}`, label: '去案件資料' }
    default:
      return { to: viaAgendaPath(listPath('needs', caseId)), label: `去${finalKindNames.needs}` }
  }
}

export function lineScreen(caseId: number, line: AgendaLine): { to: string; label: string } | null {
  if (line.closed && !line.inPersonAt) {
    return null
  }
  switch (line.kind) {
    case 'own':
    case 'promise':
      return null
    case 'request': {
      const tab = line.source ? questionTabs[line.source] : 'changes'
      return { to: viaAgendaPath(`/cases/${caseId}?tab=${tab}`), label: '去回覆業主' }
    }
    case 'intake':
      return intakeScreen(caseId, line.key)
    case 'proposal':
      return { to: viaAgendaPath(`/proposals/${line.id}`), label: '去設計提案' }
    case 'design_agreement':
      return { to: viaAgendaPath(`/design-agreements/${line.id}`), label: '去設計委託單' }
    case 'need':
    case 'needs':
    case 'outlets':
    case 'cabinets':
    case 'lights':
    case 'doors':
    case 'aircons': {
      const kind = line.kind === 'need' ? 'needs' : line.kind
      return { to: viaAgendaPath(listPath(kind, caseId)), label: `去${finalKindNames[kind]}` }
    }
    default: {
      const kind: FinalKind = line.kind
      return { to: viaAgendaPath(line.gap?.kind === 'selection_price' ? gapScreen(caseId, line.gap, 'selections') : recordScreen(caseId, kind, { id: line.id ?? 0 }, 'selections')), label: `去${finalKindNames[kind]}` }
    }
  }
}

export function agendaWhen(next: MeetingAgenda['next'], today: string): string {
  return next ? [appointmentDayLabel(next.startsOn, today), appointmentWhen(next)].filter(Boolean).join(' ') : ''
}
