import type { ComponentProps } from 'react'
import { useDialogKeys } from '../../lib/useDialogKeys.ts'
import HandbookOptions from './HandbookOptions.tsx'

type Props = ComponentProps<typeof HandbookOptions> & { onClose: () => void }

function HandbookOptionsSheet({ onClose, ...options }: Props) {
  const closeButton = useDialogKeys<HTMLButtonElement>({ Escape: onClose })
  return (
    <>
      <button type="button" className="sheet-backdrop" aria-label="關閉選內容" tabIndex={-1} onClick={onClose} />
      <div className="sheet sheet--short" role="dialog" aria-modal="true" aria-label="選內容">
        <div className="sheet__header sheet__header--title">
          <h2 className="sheet__title">選內容</h2>
          <button ref={closeButton} type="button" className="button button--secondary" onClick={onClose}>
            完成
          </button>
        </div>
        <HandbookOptions {...options} />
      </div>
    </>
  )
}

export default HandbookOptionsSheet
