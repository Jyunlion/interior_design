import type { DrawingSet, DrawingSetSheet, DrawingSheetKind, DocumentUpload } from '../api/types.ts'
import { listPath } from './casePlaces.ts'
import { startsSoon } from './crewReadiness.ts'
import { formatDay } from './dateText.ts'
import { titleFromFileName, type DocumentGroup } from './documents.ts'
import { approvalStage } from './drawingStatus.ts'

const mostTradesOnADrawing = 5
const longestTitle = 100

export type NeededText = { text: string; urgent: boolean }

export function neededText({ need, trades }: DrawingSetSheet, today: string): NeededText {
  if (!need) {
    return { text: `${trades.join('、')}還沒排進場`, urgent: false }
  }
  if (need.startsOn < today) {
    return { text: `${need.trade} ${formatDay(need.startsOn)}已經進場`, urgent: true }
  }
  return { text: `${need.trade} ${need.startsOn === today ? '今天' : formatDay(need.startsOn)}進場前要`, urgent: startsSoon(need.startsOn, today) }
}

const cabinetTable = (caseId: number, count: number) => ({ text: `有櫃體表（${count} 個）`, to: listPath('cabinets', caseId) })

const tables: Partial<Record<DrawingSheetKind, (caseId: number, count: number) => { text: string; to: string }>> = {
  outlets: (caseId, count) => ({ text: `有開關插座表（${count} 項）`, to: listPath('outlets', caseId) }),
  lights: (caseId, count) => ({ text: `有燈具表（${count} 項）`, to: listPath('lights', caseId) }),
  woodwork: cabinetTable,
  cabinets: cabinetTable,
  kitchen: cabinetTable,
  paint: (caseId, count) => ({ text: `選材有 ${count} 項油漆`, to: `/cases/${caseId}?tab=selections` }),
}

export function tableOf({ kind, listed }: DrawingSetSheet, caseId: number): { text: string; to: string } | undefined {
  return listed ? tables[kind]?.(caseId, listed) : undefined
}

export function drawingFacts(sheet: DrawingSetSheet, drawing: DrawingSetSheet['drawings'][number], groups: DocumentGroup[], today: string): string {
  const latest = groups.find((group) => group.latest.groupId === drawing.groupId)?.latest
  const stage = latest ? approvalStage(latest, today) : 'none'
  const client = stage === 'signed' ? '業主已簽' : stage === 'none' ? '' : '業主還沒簽'
  const crew = drawing.crew === 'opened' ? '師傅開過' : drawing.crew === 'sent' ? '已傳給師傅' : sheet.need ? '還沒傳給師傅' : ''
  return [client, crew].filter(Boolean).join('・')
}

export function setCounts({ sheets }: DrawingSet) {
  const having = (...states: DrawingSetSheet['state'][]) => sheets.filter(({ state }) => states.includes(state))
  return { missing: having('missing'), settled: having('ready', 'listed'), skipped: having('skipped') }
}

export function sheetUpload({ name, trades }: DrawingSetSheet, file: Pick<File, 'name'>, single: boolean): DocumentUpload {
  const title = single ? name : `${name} ${titleFromFileName(file.name)}`.slice(0, longestTitle)
  return { title, category: 'drawing', note: '', clientVisible: true, trades: trades.slice(0, mostTradesOnADrawing) }
}
