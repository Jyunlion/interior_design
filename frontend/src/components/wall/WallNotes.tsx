import { Link } from 'react-router'
import type { SiteWallNote } from '../../api/types.ts'
import { privacyText } from '../../lib/siteWall.ts'
import { caseFormPath } from '../../lib/casePlaces.ts'

type Props = { caseId: number; notes: SiteWallNote[]; ticked: ReadonlySet<number>; onToggle: (index: number) => void }

function NoteTick({ note, checked, onToggle }: { note: SiteWallNote; checked: boolean; onToggle: () => void }) {
  return (
    <li>
      <label className="wall-tick">
        <input type="checkbox" checked={checked} onChange={onToggle} />
        <span>
          {note.text}
          {note.private && <small className="wall-tick__why">{privacyText[note.private]}</small>}
        </span>
      </label>
    </li>
  )
}

function WallNotes({ caseId, notes, ticked, onToggle }: Props) {
  const listed = notes.map((note, index) => ({ note, index }))
  const open = listed.filter(({ note }) => !note.private)
  const held = listed.filter(({ note }) => note.private)
  const exposed = held.some(({ index }) => ticked.has(index))
  if (notes.length === 0) {
    return (
      <section className="wall-options__part">
        <h2>工地須知</h2>
        <p className="muted">
          還沒寫工地須知。<Link to={caseFormPath(caseId, 'site')}>去寫</Link>
        </p>
      </section>
    )
  }
  const rows = (group: typeof listed) => (
    <ul className="wall-ticks">
      {group.map(({ note, index }) => (
        <NoteTick key={index} note={note} checked={ticked.has(index)} onToggle={() => onToggle(index)} />
      ))}
    </ul>
  )
  return (
    <section className="wall-options__part">
      <h2>工地須知</h2>
      {open.length > 0 && rows(open)}
      {held.length > 0 && (
        <div className="wall-held" role="group" aria-label="先不印的須知">
          <p>
            <strong>這 {held.length} 條先不印</strong>，貼在牆上誰都看得到。
          </p>
          {rows(held)}
          {exposed && (
            <p className="text-danger" role="status">
              勾起來的會印在牆上，路過的人也看得到。
            </p>
          )}
        </div>
      )}
    </section>
  )
}

export default WallNotes
