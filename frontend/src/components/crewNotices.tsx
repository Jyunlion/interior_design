import { Link } from 'react-router'
import { unseenChangeText } from '../lib/crewChanges.ts'
import { crewLabel } from '../lib/drawingUpdates.ts'
import type { SheetNotice } from '../lib/sheetNotices.ts'
import type { ListCrews } from './useListCrews.ts'
import { scheduleAnchor } from '../lib/casePlaces.ts'

type Watched = { news: ListCrews; caseId: number; redo: string; held: boolean; sending: boolean }

export function crewNotices({ news: { crews, finished, news, busy, tell }, caseId, redo, held, sending }: Watched): SheetNotice[] {
  if (held) {
    const waiting = [...crews, ...finished]
    return waiting.length === 0 ? [] : [{ id: 'crew-held', kind: 'crewHeld', quiet: true, title: `${waiting.map(crewLabel).join('、')}還沒看過修改，等業主確認再告訴${waiting.length > 1 ? '他們' : '他'}` }]
  }
  const untold = crews.map((crew): SheetNotice => {
    const telling = news?.assignment.id === crew.id
    return {
      id: `crew-${crew.id}`,
      kind: 'crewOutdated',
      title: `${crewLabel(crew)}：${unseenChangeText(crew)}`,
      act: telling ? undefined : { label: '告訴師傅', disabled: busy, onSelect: () => tell(crew) },
      action: telling
        ? undefined
        : () => (
            <button type="button" className={`button ${news || sending ? 'button--secondary' : 'button--primary'} button--small`} disabled={busy} aria-label={`LINE 告訴師傅：${crewLabel(crew)}改了什麼`} onClick={() => tell(crew)}>
              LINE 告訴師傅
            </button>
          ),
    }
  })
  const redoing = finished.map(
    (crew): SheetNotice => ({
      id: `crew-${crew.id}`,
      kind: 'crewFinishedOutdated',
      title: `${crewLabel(crew)}已回報完工，回報時還沒看到這些修改`,
      hint: <p>{redo}</p>,
      action: () => (
        <Link className="button button--secondary button--small" to={`/cases/${caseId}?tab=schedule#${scheduleAnchor(crew.id)}`}>
          去排程請他補做
        </Link>
      ),
    }),
  )
  return [...untold, ...redoing]
}
