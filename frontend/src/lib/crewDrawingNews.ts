import type { Case, CaseCrewAssignment, CaseDocument, CrewDrawingStatus } from '../api/types.ts'
import { crewNewsMessage } from './crewChanges.ts'
import type { CrewNews } from './drawingStatus.ts'
import { crewDrawingStatusText, crewLabel, crewsNotSeen, drawingUpdateMessage } from './drawingUpdates.ts'
import { crewsMissingPins, missingPinsStatus, missingPinsText } from './pinChanges.ts'
import { shareUrl } from './share.ts'

export type WaitingCrew = { assignmentId: number; name: string; status: string; title: string; message: (token: string) => string }

const newsMessage = (assignment: CaseCrewAssignment, token: string) => crewNewsMessage({ assignment, before: assignment.dateChange ?? undefined }, shareUrl(token))

function missesVersion(caseData: Case, crew: CrewDrawingStatus, today: string, missing?: CaseCrewAssignment): WaitingCrew {
  const name = crewLabel(crew)
  return {
    assignmentId: crew.assignmentId,
    name,
    status: [crewDrawingStatusText(crew, today), ...(missing ? [missingPinsText(missing, crew.groupId)] : [])].join('・'),
    title: `告訴${name}圖面更新了`,
    message: (token) => (missing ? newsMessage(missing, token) : drawingUpdateMessage(caseData, crew)),
  }
}

function missesPins(crew: CaseCrewAssignment, groupId: number, today: string): WaitingCrew {
  const name = crewLabel(crew)
  return { assignmentId: crew.id, name, status: missingPinsStatus(crew, groupId, today), title: `告訴${name}圖上改了哪裡`, message: (token) => newsMessage(crew, token) }
}

export type SheetCrews = { version: WaitingCrew[]; pins: WaitingCrew[]; affected: number }

export function crewsOnSheet(caseData: Case, { groupId }: Pick<CaseDocument, 'groupId'>, { crewViews, crews }: CrewNews, today: string): SheetCrews {
  const affected = crewViews.crews.filter((crew) => crew.groupId === groupId)
  const unseen = crewsNotSeen(affected, groupId)
  const missing = crewsMissingPins(crews, groupId)
  return {
    version: unseen.map((crew) => missesVersion(caseData, crew, today, missing.find(({ id }) => id === crew.assignmentId))),
    pins: missing.filter(({ id }) => !unseen.some(({ assignmentId }) => assignmentId === id)).map((crew) => missesPins(crew, groupId, today)),
    affected: affected.length,
  }
}
