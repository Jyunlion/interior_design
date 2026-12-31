import type { Case, CaseSummary, DesignOverview, DesignStageStep, FinalKind, OpenFinalItem } from '../api/types.ts'
import { firstMeetingPath } from './agendaPath.ts'
import { beforeSigning } from './attention.ts'
import type { CaseTabTarget } from './caseTabs.ts'
import { monthDay } from './dateText.ts'
import { finalHeadline, gapKind, hasUnstarted } from './finalDesign.ts'
import { leftOpenText } from './leftOpen.ts'
import { finalPath } from './listEntry.ts'
import { spacesPath } from './spacePaths.ts'
import { surfacesPath } from './surfaces.ts'
import type { ListKind } from './casePlaces.ts'
import { estimatePath, furnishingsPath, listPath } from './casePlaces.ts'
import { designStepTarget, type DesignStepTarget, nextStepText, visibleDesignStage } from './designStage.ts'
import type { DesignShape } from './designShapes.ts'
import { materialOrderAlertCount } from './summaryCounts.ts'
import { selectionsToOrderCount } from './caseFocus.ts'

export type RowMark = 'none' | 'started' | 'waiting' | 'act' | 'done'

export type RowState = { text: string; mark: RowMark; telling?: boolean }

export type NextStep = { text: string; opens: DesignStepTarget }

export type DesignRow = RowState & { key: DesignShape; title: string; opens: { to: string } | { tab: CaseTabTarget }; next?: NextStep; occasional?: boolean }

export type DesignRowGroup = { title: string; rows: DesignRow[] }

export type SplitRows = { now: DesignRow[]; later: DesignRow[]; folded: DesignRow[] }

const notStarted: RowState = { text: '還沒開始', mark: 'none' }

function act(text: string): RowState {
  return { text, mark: 'act' }
}

function started(text: string): RowState {
  return { text, mark: 'started' }
}

function waiting(text: string): RowState {
  return { text, mark: 'waiting' }
}

function done(text: string): RowState {
  return { text, mark: 'done' }
}

type SentState = Pick<OpenFinalItem, 'sent' | 'edited' | 'asked' | 'leftOpen' | 'undecided'>

function sentState({ sent, edited, asked, leftOpen, undecided = 0 }: SentState, answer: string): RowState {
  if (leftOpen) {
    return act(leftOpenText(undecided))
  }
  if (asked) {
    return act('業主請你修改')
  }
  if (edited) {
    return act('改過還沒傳')
  }
  return sent ? waiting(`等業主${answer}`) : started('還沒傳給業主')
}

function openOf({ final }: DesignOverview, kind: FinalKind): OpenFinalItem[] {
  return final.open.filter((item) => gapKind(item) === kind)
}

function settledCount({ final }: DesignOverview, kind: FinalKind): number {
  return final.settled.find((group) => group.kind === kind)?.records.length ?? 0
}

const toReviewIn: Record<ListKind, (summary: CaseSummary) => number | undefined> = { needs: (s) => s.needsToReview, outlets: (s) => s.outletsToReview, cabinets: (s) => s.cabinetsToReview, lights: (s) => s.lightsToReview, doors: (s) => s.doorsToReview, aircons: (s) => s.airconsToReview }

export function listState(overview: DesignOverview, kind: ListKind, summary: CaseSummary): RowState {
  const open = openOf(overview, kind)
  const asked = open.find((item) => item.asked)
  const toReview = toReviewIn[kind](summary) ?? 0
  if (asked) {
    return sentState(asked, '')
  }
  if (toReview > 0) {
    return act(`${toReview} 項等你看過`)
  }
  if (open.length > 0) {
    return sentState(open[0], '確認')
  }
  return settledCount(overview, kind) > 0 ? done('業主已確認') : notStarted
}

export function proposalState(overview: DesignOverview): RowState {
  const open = openOf(overview, 'proposal')
  const latest = open.find((item) => item.asked) ?? open[0]
  if (latest) {
    return sentState(latest, '選')
  }
  const records = overview.final.settled.find(({ kind }) => kind === 'proposal')?.records ?? []
  if (records.length === 0) {
    return notStarted
  }
  return done(records.some(({ inPerson }) => inPerson) ? '當面選定' : '業主已選定')
}

function unlessAsked(questions: number | undefined, state: RowState): RowState {
  return questions ? act(`業主有 ${questions} 則提問`) : state
}

export function agreementState({ agreement }: DesignOverview): RowState {
  if (!agreement) {
    return notStarted
  }
  if (agreement.status === 'confirmed') {
    return done('業主已簽名')
  }
  if (agreement.expired) {
    return act('已過期')
  }
  return agreement.status === 'sent' ? waiting('等業主簽名') : started('還沒傳給業主')
}

export function firstMeetingState({ firstMeeting: { asked, settled, answered, done: sorted } }: DesignOverview): RowState {
  if (sorted) {
    return done('已整理成需求')
  }
  if (settled >= asked) {
    return done('都問過了')
  }
  return answered > 0 ? started(`答了 ${answered} 題`) : { text: '還沒問', mark: 'none' }
}

export function meetingsState({ nextVisit, meetings, meetingsWaiting }: DesignOverview): RowState {
  if (nextVisit) {
    return started(`${monthDay(nextVisit.startsOn)} ${nextVisit.title}`)
  }
  if (meetingsWaiting > 0) {
    return waiting(`${meetingsWaiting} 份等業主確認`)
  }
  return meetings > 0 ? done(`${meetings} 份紀錄`) : { text: '還沒有紀錄', mark: 'none' }
}

export function stepsState({ steps }: DesignOverview, today: string): RowState {
  if (steps.total === 0) {
    return { text: '還沒排', mark: 'none' }
  }
  if (steps.finished === steps.total) {
    return done(`${steps.total} 步都完成`)
  }
  if (!steps.nextOn) {
    return started(`${steps.finished}/${steps.total} 步`)
  }
  const next = `${monthDay(steps.nextOn)} ${steps.nextName}`
  return steps.nextOn < today ? act(`${next}，過了`) : started(next)
}

export function measurementState({ measuredSpaces }: DesignOverview, unsaved: boolean): RowState {
  if (unsaved) {
    return act('這台裝置有沒儲存的')
  }
  return measuredSpaces > 0 ? done(`${measuredSpaces} 個空間`) : { text: '還沒量', mark: 'none' }
}

export function surfacesState(overview: DesignOverview): RowState {
  const [open] = openOf(overview, 'surfaces')
  if (open) {
    return started(leftOpenText(open.undecided ?? 0))
  }
  const { surfaceSpaces, surfaceSpacesUnchosen: unchosen } = overview
  if (surfaceSpaces === 0) {
    return unchosen > 0 ? { text: `${unchosen} 間還沒選`, mark: 'none', telling: true } : notStarted
  }
  return unchosen > 0 ? started(`${unchosen} 間還沒選完`) : done(`${surfaceSpaces} 個空間都選了`)
}

export function furnishingsState({ furnishings: { total, ready, needsStyle } }: DesignOverview): RowState {
  if (total === 0) {
    return { text: '還沒列', mark: 'none' }
  }
  if (ready === total) {
    return done(`${total} 項都到了`)
  }
  return started(needsStyle > 0 ? `${total} 項，${needsStyle} 項沒定` : `${ready}/${total} 項到了`)
}

export function spacesState({ spaces }: DesignOverview): RowState {
  return spaces > 0 ? started(`${spaces} 個空間`) : { text: '一間一間看', mark: 'none' }
}

export function drawingsState(overview: DesignOverview): RowState {
  const open = openOf(overview, 'drawings')
  const sent = open.filter((item) => item.sent).length
  if (sent > 0) {
    return waiting(`${sent} 份等業主簽名`)
  }
  if (open.length > 0) {
    return started(`${open.length} 份還沒傳`)
  }
  const signed = settledCount(overview, 'drawings')
  const others = overview.final.unsigned.length
  if (signed > 0) {
    return done(`${signed} 份已簽名`)
  }
  return others > 0 ? started(`${others} 份`) : { text: '還沒有圖面', mark: 'none' }
}

function namesIn(items: OpenFinalItem[]): number {
  return items.reduce((sum, { names }) => sum + (names?.length ?? 1), 0)
}

function selectionAlert(summary: CaseSummary): string {
  const toOrder = selectionsToOrderCount(summary)
  const late = materialOrderAlertCount(summary)
  const facts: [number, string][] = [
    [toOrder, '項該下訂'],
    [late, '項到貨要追'],
    [summary.clientItemsDue ?? 0, '項自備品快到期'],
    [summary.selectionsToRedo ?? 0, '項要再找'],
    [summary.sizesToReview ?? 0, '項尺寸等你看過'],
  ]
  const [found] = facts.filter(([count]) => count > 0).map(([count, unit]) => `${count} ${unit}`)
  return found ?? ''
}

export function selectionsState(overview: DesignOverview, summary: CaseSummary): RowState {
  const alert = selectionAlert(summary)
  if (alert) {
    return act(alert)
  }
  const open = openOf(overview, 'selections')
  if (open.length > 0) {
    const text = `${namesIn(open)} 項沒定`
    return open.every((item) => item.sent) ? waiting(text) : started(text)
  }
  const settled = settledCount(overview, 'selections')
  if (settled > 0) {
    return done(`${settled} 項都定了`)
  }
  return overview.final.absent.includes('selections') ? notStarted : started('整理中')
}

export function finalState({ final }: DesignOverview): RowState {
  const text = finalHeadline(final)
  if (final.open.length > 0 || (final.settled.length > 0 && hasUnstarted(final))) {
    return started(text)
  }
  return final.settled.length > 0 ? done(text) : { text: '還沒有內容', mark: 'none' }
}

const fewestToFold = 2

export function splitRows(rows: DesignRow[], loaded: boolean): SplitRows {
  const untouched = ({ mark, next }: DesignRow) => mark === 'none' && !next
  const foldable = rows.filter((row) => loaded && untouched(row) && row.occasional && !row.telling)
  const folded = foldable.length < fewestToFold ? [] : foldable
  return { now: rows.filter((row) => !untouched(row)), later: rows.filter((row) => untouched(row) && !folded.includes(row)), folded }
}

const notLoaded: RowState = { text: '', mark: 'none' }

function rowOfStep({ key, on, unsent }: DesignStageStep): DesignShape | null {
  switch (key) {
    case 'meet':
      return on && !unsent ? 'first-meeting' : 'meetings'
    case 'measure':
      return 'measurements'
    case 'proposal':
      return 'proposals'
    case 'choices':
      return 'final'
    case 'estimate':
    case 'agreement':
    case 'needs':
      return key
    default:
      return null
  }
}

function nextStepIn(caseData: Case): { row: DesignShape; next: NextStep } | null {
  const stage = visibleDesignStage(caseData)
  const step = stage?.steps.find(({ key }) => key === stage.next)
  const row = step && !stage?.dismissed && rowOfStep(step)
  return row ? { row, next: { text: nextStepText(step, stage?.intakeAnswered), opens: designStepTarget(caseData.id, step) } } : null
}

export function designRows(caseData: Case, overview: DesignOverview | null, today: string, unsavedMeasurements: boolean): DesignRowGroup[] {
  const { id, summary } = caseData
  const read = (state: (loaded: DesignOverview) => RowState) => (overview ? state(overview) : notLoaded)
  const list = (kind: ListKind, title: string): DesignRow => ({ key: kind, title, opens: { to: listPath(kind, id) }, occasional: kind !== 'needs', ...read((loaded) => listState(loaded, kind, summary)) })
  const askFirst: DesignRow[] =
    beforeSigning(caseData) && !caseData.archivedAt ? [{ key: 'first-meeting', title: '第一次見面要問的', opens: { to: firstMeetingPath(id) }, ...read(firstMeetingState) }] : []
  const step = nextStepIn(caseData)
  const estimate: DesignRow[] = step?.row === 'estimate' ? [{ key: 'estimate', title: '概算', opens: { to: estimatePath(id) }, text: '', mark: 'none' }] : []
  const groups: DesignRowGroup[] = [
    {
      title: '見面與約定',
      rows: [
        ...askFirst,
        { key: 'meetings', title: '見面與會議紀錄', opens: { tab: 'meetings' }, ...read((loaded) => unlessAsked(summary.openMeetingQuestions, meetingsState(loaded))) },
        ...estimate,
        { key: 'agreement', title: '設計委託', opens: { tab: 'design-agreement' }, ...read((loaded) => unlessAsked(summary.openAgreementQuestions, agreementState(loaded))) },
        { key: 'steps', title: '設計時程', opens: { tab: 'design-steps' }, ...read((loaded) => stepsState(loaded, today)) },
      ],
    },
    {
      title: '需求與提案',
      rows: [
        list('needs', '需求清單'),
        { key: 'measurements', title: '丈量尺寸', opens: { to: `/cases/${id}/measurements` }, ...read((loaded) => measurementState(loaded, unsavedMeasurements)) },
        { key: 'proposals', title: '設計提案', opens: { tab: 'proposals' }, ...read(proposalState) },
      ],
    },
    {
      title: '圖面與定案',
      rows: [
        { key: 'spaces', title: '空間總覽', opens: { to: spacesPath(id) }, occasional: true, ...read(spacesState) },
        { key: 'drawings', title: '圖面', opens: { tab: 'documents' }, ...read((loaded) => unlessAsked(summary.openDrawingQuestions, drawingsState(loaded))) },
        { key: 'selections', title: '選材', opens: { tab: 'selections' }, ...read((loaded) => selectionsState(loaded, summary)) },
        { key: 'surfaces', title: '面材表', opens: { to: surfacesPath(id) }, occasional: true, ...read(surfacesState) },
        { key: 'furnishings', title: '軟裝採購', opens: { to: furnishingsPath(id) }, occasional: true, ...read(furnishingsState) },
        list('outlets', '開關插座表'),
        list('lights', '燈具表'),
        list('doors', '室內門表'),
        list('aircons', '冷氣配置表'),
        list('cabinets', '櫃體表'),
        { key: 'final', title: '定案總覽', opens: { to: finalPath(id) }, occasional: true, ...read(finalState) },
      ],
    },
  ]
  return step ? groups.map(({ title, rows }) => ({ title, rows: rows.map((row) => (row.key === step.row ? { ...row, next: step.next } : row)) })) : groups
}
