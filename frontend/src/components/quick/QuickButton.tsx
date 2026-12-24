import { Suspense, useRef } from 'react'
import { useBackLayer } from '../../lib/backLayer.ts'
import { useUnsavedCount } from '../../lib/quickDraftKeys.ts'
import type { QuickPageCase } from '../../lib/quickPageCase.ts'
import { QuickCaptureSheet } from './lazySheet.ts'
import '../../styles/quick-button.css'

type Props = { pageCase?: QuickPageCase; labelled?: boolean }

function QuickButton({ pageCase, labelled = false }: Props) {
  const { open, show, close, hide } = useBackLayer()
  const unsaved = useUnsavedCount()
  const button = useRef<HTMLButtonElement>(null)

  return (
    <>
      <button
        ref={button}
        type="button"
        className="button button--primary quick-button"
        aria-label={unsaved > 0 ? `快速新增，${unsaved} 筆還沒存` : '快速新增'}
        aria-haspopup="dialog"
        onClick={show}
      >
        <span className="quick-button__plus" aria-hidden="true" />
        {labelled && <span className="quick-bar__text">快速新增</span>}
        {unsaved > 0 && <span className="quick-button__count">{unsaved}</span>}
      </button>
      {open && (
        <Suspense fallback={<div className="sheet-backdrop" />}>
          <QuickCaptureSheet opener={button} pageCase={pageCase} onClose={close} onLeave={hide} />
        </Suspense>
      )}
    </>
  )
}

export default QuickButton
