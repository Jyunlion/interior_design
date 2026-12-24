import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { useDialogKeys } from '../../lib/useDialogKeys.ts'

type Turn = { title: string; go: () => void }

type Props = {
  title: string
  beside: boolean
  origin?: { label: string; to: string }
  place?: { position: string; previous?: Turn; next?: Turn }
  onClose: () => void
  children: ReactNode
}

function TurnButton({ label, mark, turn }: { label: string; mark: string; turn?: Turn }) {
  return (
    <button type="button" className="pane__turn" aria-label={turn ? `${label}：${turn.title}` : label} disabled={!turn} onClick={turn?.go}>
      <span aria-hidden="true">{mark}</span>
    </button>
  )
}

function SelectionPane({ title, beside, origin, place, onClose, children }: Props) {
  const onTop = (act?: () => void) => () => {
    if (document.querySelectorAll('[aria-modal]').length === 1) {
      act?.()
    }
  }
  const backRef = useDialogKeys<HTMLElement>({ Escape: onTop(onClose), ArrowLeft: onTop(place?.previous?.go), ArrowRight: onTop(place?.next?.go) }, !beside)
  const previous = place && <TurnButton label="上一項" mark="‹" turn={place.previous} />
  const next = place && <TurnButton label="下一項" mark="›" turn={place.next} />

  return (
    <section className={`pane ${beside ? 'pane--beside' : 'pane--over'}`} role={beside ? 'region' : 'dialog'} aria-modal={beside ? undefined : true} aria-label={title}>
      <header className="pane__head">
        {!beside &&
          (origin ? (
            <Link ref={(link) => void (backRef.current = link)} className="pane__back" to={origin.to}>
              <span aria-hidden="true">‹</span> {origin.label}
            </Link>
          ) : (
            <button ref={(button) => void (backRef.current = button)} type="button" className="pane__back" onClick={onClose}>
              <span aria-hidden="true">‹</span> 選材
            </button>
          ))}
        <h2>{title}</h2>
        {beside && (
          <>
            {previous}
            {next}
            <button type="button" className="button button--quiet button--small" onClick={onClose}>
              關閉
            </button>
          </>
        )}
      </header>
      <div key={title} className="pane__body">
        {children}
      </div>
      {!beside && place && (
        <footer className="pane__bar">
          {previous}
          <button type="button" className="button button--quiet" onClick={onClose}>
            全部選材 <span className="muted">{place.position}</span>
          </button>
          {next}
        </footer>
      )}
    </section>
  )
}

export default SelectionPane
