import type { SurfaceInput, SurfaceSchedule } from '../api/types.ts'
import { type FinishView, gapsOf, gapsText, type RoomView, sizeText, stateLabels, surfaceLabels, type SurfaceView, quoteText } from '../lib/surfaces.ts'
import type { RowEditors } from '../lib/useRowEditors.ts'
import RowEditor from './RowEditor.tsx'
import SurfaceEditor from './SurfaceEditor.tsx'

type Props = { room: RoomView; schedule: SurfaceSchedule; rows: RowEditors; startsOpen: boolean; onSave: (surfaces: SurfaceInput[]) => Promise<boolean> }

function StateBadge({ state }: Pick<FinishView, 'state'>) {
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

function FinishLine({ surface, view }: { surface: SurfaceView; view: FinishView }) {
  const amount = amountText(surface, view)
  return (
    <span className={`surface-line${view.part ? ' surface-line--part' : ''}`}>
      <span className="surface-line__head">
        <span className="group__title">{view.part || surfaceLabels[surface.surface]}</span>
        <StateBadge state={view.state} />
      </span>
      {view.title && (
        <span>
          {view.title}
          {view.spec && <span className="muted">　{view.spec}</span>}
        </span>
      )}
      {amount && <span className={view.net === null ? 'text-warning' : 'muted surface-line__size'}>{amount}</span>}
    </span>
  )
}

function SurfaceRow({ surface, schedule, rows, onSave }: { surface: SurfaceView } & Pick<Props, 'schedule' | 'rows' | 'onSave'>) {
  const key = `${surface.space}-${surface.surface}`
  return (
    <li>
      <button type="button" className="surface-row" aria-expanded={rows.isOpen(key)} onClick={() => rows.toggle(key)}>
        {[surface.main, ...surface.parts].map((view) => (
          <FinishLine key={view.part} surface={surface} view={view} />
        ))}
        {surface.overflow && <span className="text-warning">分出去的比整面還大，請檢查尺寸</span>}
      </button>
      <RowEditor rows={rows} row={key}>
        <SurfaceEditor surface={surface} schedule={schedule} onSave={onSave} onDone={() => rows.close(key)} />
      </RowEditor>
    </li>
  )
}

function SurfaceRoom({ room, schedule, rows, startsOpen, onSave }: Props) {
  const gaps = gapsText(gapsOf(room.surfaces))
  return (
    <details id={`surfaces-${room.space}`} className="surface-room" open={startsOpen}>
      <summary>
        <span className="group__main">
          <h2>{room.space}</h2>
          <span className={gaps ? 'text-warning' : 'muted'}>{gaps || '都定了'}</span>
          {!room.measured && <span className="muted">丈量裡沒有這個空間，可能改過名稱或刪掉了</span>}
        </span>
      </summary>
      <ul>
        {room.surfaces.map((surface) => (
          <SurfaceRow key={surface.surface} surface={surface} schedule={schedule} rows={rows} onSave={onSave} />
        ))}
      </ul>
    </details>
  )
}

export default SurfaceRoom
