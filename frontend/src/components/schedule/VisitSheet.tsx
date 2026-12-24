import { type ReactNode, type RefObject, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useModalFocus } from '../../lib/useModalFocus.ts'
import '../../styles/schedule-board.css'

type Props = { title: string; opener: RefObject<HTMLElement | null>; onClose: () => void; children: ReactNode; tall?: boolean; beside?: boolean }

function VisitSheet({ title, opener, onClose, children, tall = false, beside = false }: Props) {
  const sheet = useRef<HTMLDivElement>(null)
  useModalFocus(sheet, opener, title, !beside)
  return createPortal(
    <>
      {!beside && <button type="button" className="sheet-backdrop" aria-label={`關閉${title}`} tabIndex={-1} onClick={onClose} />}
      <div ref={sheet} className={`sheet visit-sheet${tall ? '' : ' sheet--short'}`} role="dialog" aria-modal={!beside} aria-label={title} tabIndex={-1} onKeyDown={(event) => event.key === 'Escape' && !event.nativeEvent.isComposing && onClose()}>
        <div className="sheet__header sheet__header--title">
          <h2 className="sheet__title">{title}</h2>
          <button type="button" className="button button--quiet button--small" onClick={onClose}>
            關閉
          </button>
        </div>
        {children}
      </div>
    </>,
    document.body,
  )
}

export default VisitSheet
