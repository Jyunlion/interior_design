import type { ProgressStage, ProgressStageItem } from '../api/types.ts'

function monthDay(isoDate: string): string {
  const [, month, day] = isoDate.split('-')
  return `${Number(month)}/${Number(day)}`
}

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

function notStartedLine({ startsOn, firstEntryOn }: ProgressStage): string {
  const parts = [startsOn && `預計 ${monthDay(startsOn)} 開工`, firstEntryOn && firstEntryOn !== startsOn && `第一個工班 ${monthDay(firstEntryOn)} 進場`].filter(Boolean)
  return parts.length > 0 ? `尚未開工，${parts.join('・')}` : '尚未開工'
}

export function stageHeadline(stage: ProgressStage): string {
  switch (stage.phase) {
    case 'accepted':
      return '已驗收'
    case 'finished':
      return '已完工，等待驗收'
    case 'not_started':
      return notStartedLine(stage)
    default:
      return currentLine(stage.current)
  }
}

export function stageNextLine(stage: ProgressStage): string {
  if (stage.phase !== 'working' || stage.next.length === 0) {
    return ''
  }
  return `下一步：${stage.next.map((item) => item.trade).join('、')} ${monthDay(stage.next[0].startsOn)} 進場`
}

export function stagePercentLine(stage: ProgressStage): string {
  return stage.phase === 'working' && stage.percent ? `約完成 ${stage.percent}%` : ''
}

export function stageCheckingLine(stage: ProgressStage): string {
  const trades = checkingTrades(stage)
  return stage.phase === 'working' && trades ? `${trades}已回報完工，設計師確認後才算完成` : ''
}

function shortCurrent(current: ProgressStageItem[]): string {
  return current.length === 0 ? '目前：今天沒有工班進場' : `目前：${current.map((item) => item.trade).join('、')}進行中`
}

export function stageSummaryLine(stage: ProgressStage): string {
  if (stage.phase !== 'working') {
    return stageHeadline(stage)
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
