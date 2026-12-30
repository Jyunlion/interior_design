import { Link } from 'react-router'
import type { SurfaceInput, SurfaceKey, SurfaceSchedule } from '../api/types.ts'
import { finishText, type FinishView, gapsOf, gapsText, type RoomView, sizeText, stateLabels, surfaceLabels, surfaceRowKey, type SurfaceView, quoteText } from '../lib/surfaces.ts'
import { hiddenFromCrew } from '../lib/surfaceVisibility.ts'
import type { Spec } from '../lib/sharedSpecs.ts'
import type { RowEditors } from '../lib/useRowEditors.ts'
import RowEditor from './RowEditor.tsx'
import SeenBy from './SeenBy.tsx'
import SurfaceSwatch from './SurfaceSwatch.tsx'
import SurfaceEditor from './SurfaceEditor.tsx'

type Props = { caseId: number; room: RoomView; schedule: SurfaceSchedule; rows: RowEditors; shared: Spec[]; startsOpen: boolean; onSave: (surfaces: SurfaceInput[]) => Promise<boolean> }

const sectionOrder: SurfaceKey[] = ['ceiling', 'wall', 'floor']

function shownFinish({ main, parts }: SurfaceView): FinishView {
  return main.state === 'covered' ? (parts[0] ?? main) : main
}

function StateBadge({ state }: Pick<FinishView, 'state'>) {
  if (state === 'own') {
    return <SeenBy who="me" />
  }
  const { label, tone } = stateLabels[state]
  return tone === 'muted' ? <span className="muted">{label}</span> : <span className={`badge badge--${tone}`}>{label}</span>
}

function amountText({ surface, missing }: SurfaceView, { net, amount, finish, state }: FinishView): string {
  if (state === 'covered' || state === 'skipped') {
    return ''
  }
  if (net === null || amount === null) {
    return missing
  }
  return finish?.wastePercent ? `${sizeText(net, surface)}，加損耗 ${finish.wastePercent}% 是 ${quoteText(amount, surface)}` : sizeText(net, surface)
}

function FinishLine({ surface, view, shared }: { surface: SurfaceView; view: FinishView; shared: Spec[] }) {
  const stated = shared.some(({ label, text }) => label === surfaceLabels[surface.surface] && text === finishText(view))
  const amount = amountText(surface, view)
  return (
    <span className={`surface-line${view.part ? ' surface-line--part' : ''}`}>
      <SurfaceSwatch view={view} className="surface-line__swatch" />
      <span className="surface-line__head">
        <span className="surface-line__what">
          <span className="group__title">{view.part || surfaceLabels[surface.surface]}</span>
          {view.title && ` ${view.title}`}
          {view.spec && !stated && <span className="muted"> {view.spec}</span>}
        </span>{' '}
        <StateBadge state={view.state} />
      </span>
      {amount && <span className={view.net === null ? 'text-warning' : 'muted surface-line__size'}>{amount}</span>}
    </span>
  )
}

function SurfaceRow({ caseId, surface, schedule, rows, shared, onSave }: { surface: SurfaceView } & Pick<Props, 'caseId' | 'schedule' | 'rows' | 'shared' | 'onSave'>) {
  const key = surfaceRowKey(surface)
  const hidden = rows.isOpen(key) ? [] : hiddenFromCrew(caseId, surface)
  return (
    <li id={`surface-${key}`} className="surface-item">
      <button type="button" className="surface-row" aria-expanded={rows.isOpen(key)} onClick={() => rows.toggle(key)}>
        {[surface.main, ...surface.parts].map((view) => (
          <FinishLine key={view.part} surface={surface} view={view} shared={shared} />
        ))}
        {surface.overflow && <span className="text-warning">分出去的比整面還大，請檢查尺寸</span>}
      </button>
      {hidden.map(({ to, label }) => (
        <Link key={to} className="surface-hidden" to={to}>
          {label} <span aria-hidden="true">›</span>
        </Link>
      ))}
      <RowEditor rows={rows} row={key}>
        <SurfaceEditor surface={surface} schedule={schedule} onSave={onSave} onDone={() => rows.close(key)} />
      </RowEditor>
    </li>
  )
}

function SurfaceRoom({ caseId, room, schedule, rows, shared, startsOpen, onSave }: Props) {
  const gaps = gapsText(gapsOf(room.surfaces))
  return (
    <details id={`surfaces-${room.space}`} className="surface-room" open={startsOpen}>
      <summary>
        <span className="surface-section" aria-hidden="true">
          {sectionOrder.map((key) => {
            const surface = room.surfaces.find((each) => each.surface === key)
            return surface && <SurfaceSwatch key={key} view={shownFinish(surface)} className={`surface-section__${key}`} />
          })}
        </span>
        <span className="surface-room__name">
          <h2>{room.space}</h2>
          <span className={gaps ? 'surface-room__gaps text-warning' : 'surface-room__gaps muted'}>{gaps || '都定了'}</span>
          {!room.measured && <span className="muted">丈量裡沒有這個空間，可能改過名稱或刪掉了</span>}
        </span>
      </summary>
      <ul>
        {room.surfaces.map((surface) => (
          <SurfaceRow key={surface.surface} caseId={caseId} surface={surface} schedule={schedule} rows={rows} shared={shared} onSave={onSave} />
        ))}
      </ul>
    </details>
  )
}

export default SurfaceRoom
