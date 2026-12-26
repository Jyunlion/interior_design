import { type RefObject, useRef } from 'react'
import { createPortal } from 'react-dom'
import type { PhoneAgreementPlace } from '../../api/types.ts'
import { useGuardedClose } from '../../lib/unsavedEdits.ts'
import { useKeyboardInset } from '../../lib/useKeyboardInset.ts'
import { useModalFocus } from '../../lib/useModalFocus.ts'
import AgreementForm from './AgreementForm.tsx'

type Props = { place: PhoneAgreementPlace; opener: RefObject<HTMLElement | null>; onClose: () => void }

const title = '電話講好的'

function AgreementSheet({ place, opener, onClose }: Props) {
  const sheet = useRef<HTMLDivElement>(null)
  useModalFocus(sheet, opener, title)
  useKeyboardInset(sheet)
  const close = useGuardedClose(sheet, onClose)
  return createPortal(
    <>
      <button type="button" className="sheet-backdrop phone-sheet__backdrop" aria-label={`關閉${title}`} tabIndex={-1} onClick={close} />
      <div ref={sheet} className="sheet sheet--short phone-sheet" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} onKeyDown={(event) => event.key === 'Escape' && !event.nativeEvent.isComposing && close()}>
        <div className="sheet__header sheet__header--title">
          <h2 className="sheet__title">{title}</h2>
          <button type="button" className="button button--quiet button--small" onClick={close}>
            關閉
          </button>
        </div>
        <AgreementForm place={place} onClose={onClose} />
      </div>
    </>,
    document.body,
  )
}

export default AgreementSheet
