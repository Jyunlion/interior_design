import { useId } from 'react'
import { flushSync } from 'react-dom'
import { fewLines, nextUnopened, type Room } from '../../lib/clientRooms.ts'
import { revealRoom } from '../../lib/revealRoom.ts'
import type { OpenRooms } from '../../lib/useOpenRooms.ts'
import ClientListRow from './ClientListRow.tsx'
import type { ClientListDesk } from './ClientListView.tsx'
import '../../styles/client-rooms.css'

type Props<L> = {
  desk: Pick<ClientListDesk<L, never>, 'title' | 'openRows' | 'noteOf' | 'noteLabel' | 'noteExample' | 'line' | 'unit'>
  rooms: Room<L>[]
  fold: OpenRooms
  revised: boolean
  guided: boolean
  hint: boolean
  notes: Record<string, string>
  onNote?: (id: number, note: string) => void
}

function ClientListRooms<L extends { id: number; space: string }>({ desk, rooms, fold, revised, guided, hint, notes, onNote }: Props<L>) {
  const id = useId()
  const spaces = rooms.map(({ space }) => space)
  const allOpen = spaces.every((space) => fold.open.includes(space))
  const long = rooms.reduce((sum, { lines }) => sum + lines.length, 0) > fewLines
  const foldable = rooms.length > 1 && (long || !allOpen)
  const seen = spaces.filter((space) => fold.opened.includes(space)).length

  function goOn(from: string, next: string) {
    flushSync(() => fold.show([...fold.open.filter((space) => space !== from), next]))
    revealRoom(next)
  }

  function noteCount(lines: L[]): number {
    return lines.filter((line) => ((onNote && notes[line.id]) ?? desk.noteOf(line)).trim()).length
  }

  return (
    <>
      {(foldable || hint) && (
        <div className="client-rooms__bar no-print">
          <p className="muted">{[guided && long && `共 ${spaces.length} 間，看過 ${seen} 間`, hint && '點一項就能寫備註'].filter(Boolean).join('。')}</p>
          {foldable && (
            <button type="button" className="button button--quiet button--small" onClick={() => fold.show(allOpen ? [] : spaces)}>
              {allOpen ? '全部收合' : '全部展開'}
            </button>
          )}
        </div>
      )}
      {rooms.map(({ space, lines, marks, changes }, index) => {
        const open = fold.open.includes(space)
        const next = guided && open ? nextUnopened(spaces, fold.opened, space) : undefined
        const noted = noteCount(lines)
        const undecided = desk.openRows?.(lines).length ?? 0
        return (
          <section key={space} className="client-room" aria-label={space}>
            <h3>
              <button type="button" className="client-room__toggle" data-room={space} aria-expanded={open} aria-controls={`${id}-${index}`} onClick={() => fold.toggle(space)}>
                <span className="client-room__name">{space}</span>{' '}
                <span className="client-room__meta">
                  <span>
                    {lines.length} {desk.unit}
                  </span>{' '}
                  {changes > 0 && <span className="badge badge--warning">改了 {changes} {desk.unit}</span>}
                  {revised && changes === 0 && <span>沒有改</span>}{' '}
                  {undecided > 0 && <span className="badge badge--warning">{undecided} {desk.unit}還沒定</span>}{' '}
                  {noted > 0 && <span className="badge badge--sent">備註 {noted}</span>}{' '}
                  {guided && long && !open && fold.opened.includes(space) && <span className="client-room__seen no-print">✓ 看過</span>}
                </span>
              </button>
            </h3>
            <div id={`${id}-${index}`} className="client-room__body" hidden={!open}>
              <ul className="client-room__lines">
                {lines.map((line) => (
                  <ClientListRow
                    key={line.id}
                    title={desk.title(line)}
                    label={desk.noteLabel(line)}
                    example={desk.noteExample}
                    saved={desk.noteOf(line)}
                    typed={notes[line.id]}
                    mark={marks[line.id]}
                    undecided={(desk.openRows?.([line]).length ?? 0) > 0}
                    onNote={onNote && ((note) => onNote(line.id, note))}
                  >
                    {desk.line(line)}
                  </ClientListRow>
                ))}
              </ul>
              {next && (
                <button type="button" className="button button--quiet client-room__next no-print" onClick={() => goOn(space, next)}>
                  這間看過了，看{next}
                </button>
              )}
            </div>
          </section>
        )
      })}
    </>
  )
}

export default ClientListRooms
