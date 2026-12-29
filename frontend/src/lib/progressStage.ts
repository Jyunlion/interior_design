import type { ClientDesignStage, ProgressStage, ProgressStageItem } from '../api/types.ts'
import { monthDay } from './dateText.ts'
import { toCaseClient } from './myWords.ts'
import type { MessageCase } from './myWords.ts'

function dayRange(item: ProgressStageItem): string {
  return item.startsOn === item.endsOn ? monthDay(item.startsOn) : `${monthDay(item.startsOn)}–${monthDay(item.endsOn)}`
}

function checkingTrades(stage: ProgressStage): string {
  return (stage.checking ?? []).join('、')
}

function currentLine(current: ProgressStageItem[]): string {
  if (current.length === 0) {
    return '目前：今天沒有工班進場'
  }
  if (current.length === 1) {
    return `目前：${current[0].trade}進行中（${dayRange(current[0])}）`
  }
  return `目前：${current.map((item) => `${item.trade}（${dayRange(item)}）`).join('、')}進行中`
}

export const designStageLabels: Record<Exclude<ClientDesignStage, 'signed'>, string> = {
  talking: '了解需求',
  planning: '規劃設計',
  proposal: '確認設計提案',
  detailing: '細部設計與選材',
  quote: '確認報價',
  revising: '調整報價',
}

export function plannedStart({ startsOn, firstEntryOn }: ProgressStage): string {
  return [startsOn && `預計 ${monthDay(startsOn)} 開工`, firstEntryOn && firstEntryOn !== startsOn && `第一個工班 ${monthDay(firstEntryOn)} 進場`].filter(Boolean).join('・')
}

export function inDesign(stage: ProgressStage): stage is ProgressStage & { design: Exclude<ClientDesignStage, 'signed'> } {
  return stage.phase === 'not_started' && stage.design !== undefined && stage.design !== 'signed'
}

function notStartedLine(stage: ProgressStage): string {
  if (inDesign(stage)) {
    return `目前：${designStageLabels[stage.design]}`
  }
  const planned = plannedStart(stage)
  if (planned) {
    return `尚未開工，${planned}`
  }
  return stage.design === 'signed' ? '已簽約，準備開工' : '尚未開工'
}

export function firstCrewStage(stage: ProgressStage): ProgressStage | null {
  return stage.phase !== 'not_started' || stage.firstEntryOn ? stageDates(stage) : null
}

export function stageDates(stage: ProgressStage): ProgressStage | null {
  if (!inDesign(stage)) {
    return stage
  }
  return plannedStart(stage) ? { ...stage, design: undefined } : null
}

export function stageHeadline(stage: ProgressStage): string {
  switch (stage.phase) {
    case 'accepted':
      return '已驗收'
    case 'unscheduled':
      return '目前排定的工程做完了，後續工程安排好會更新在這裡'
    case 'finished':
      return '已完工，等待驗收'
    case 'not_started':
      return notStartedLine(stage)
    default:
      return currentLine(stage.current)
  }
}

export function stageNextLine(stage: ProgressStage): string {
  if (inDesign(stage)) {
    return plannedStart(stage)
  }
  if (stage.phase !== 'working' || stage.next.length === 0) {
    return ''
  }
  return `下一步：${stage.next.map((item) => item.trade).join('、')} ${monthDay(stage.next[0].startsOn)} 進場`
}

export function stagePercentLine(stage: ProgressStage): string {
  return stage.phase === 'working' && stage.percent ? `約完成 ${stage.percent}%` : ''
}

export function stageMeasure({ phase, percent }: ProgressStage): number | undefined {
  switch (phase) {
    case 'not_started':
      return 0
    case 'working':
      return percent ?? 0
    case 'finished':
    case 'accepted':
      return 100
    default:
      return undefined
  }
}

export function stageCheckingLine(stage: ProgressStage): string {
  const trades = checkingTrades(stage)
  return stage.phase === 'working' && trades ? `${trades}已回報完工，設計師確認後才算完成` : ''
}

function shortCurrent(current: ProgressStageItem[]): string {
  return current.length === 0 ? '目前：今天沒有工班進場' : `目前：${current.map((item) => item.trade).join('、')}進行中`
}

export function unscheduledLine(trades: string[]): string {
  return `目前排的工班都做完了，還有 ${trades.length} 個工種沒排`
}

export function designerStageLine(stage: ProgressStage, unscheduledTrades: string[] = []): string {
  return stage.phase === 'unscheduled' ? unscheduledLine(unscheduledTrades) : stageSummaryLine(stage)
}

export function stageSummaryLine(stage: ProgressStage): string {
  if (stage.phase !== 'working') {
    return [stageHeadline(stage), stageNextLine(stage)].filter(Boolean).join('・')
  }
  const parts = [shortCurrent(stage.current)]
  if (stage.next.length > 0) {
    parts.push(`下一步：${stage.next.map((item) => item.trade).join('、')} ${monthDay(stage.next[0].startsOn)}`)
  }
  if (checkingTrades(stage)) {
    parts.push(`${checkingTrades(stage)}已回報完工、待確認`)
  }
  if (stage.percent) {
    parts.push(`約 ${stage.percent}%`)
  }
  return parts.join('・')
}

export function progressMessage(caseData: MessageCase, beforeSiteWork = false): string {
  const contents = beforeSiteWork ? '目前進度和要您確認的項目' : '施工進度與付款紀錄'
  return toCaseClient(caseData, `「${caseData.name}」${contents}都在這裡：`)
}
