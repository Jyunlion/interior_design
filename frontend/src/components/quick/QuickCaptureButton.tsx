import { Suspense, useEffect, useRef } from 'react'
import { useBackLayer } from '../../lib/backLayer.ts'
import { store } from '../../lib/localDrafts.ts'
import { lastCaseKey, quickDraftKeys } from '../../lib/quickDraftKeys.ts'
import { QuickCaptureSheet } from './lazySheet.ts'
import '../../styles/quick-button.css'

type Props = { pageCase?: { id: number; name: string } }

function QuickCaptureButton({ pageCase }: Props) {
  const { open, show, close, hide } = useBackLayer()
  const unsaved = quickDraftKeys().length
  const caseId = pageCase?.id
  const button = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (caseId) {
      store(lastCaseKey, { id: caseId })
    }
  }, [caseId])

  return (
    <div className={pageCase && 'quick-bar'}>
      <button
        ref={button}
        type="button"
        className="button button--primary quick-button"
        aria-label={unsaved > 0 ? `快速新增，${unsaved} 筆還沒存` : '快速新增'}
        aria-haspopup="dialog"
        onClick={show}
      >
        <span className="quick-button__plus" aria-hidden="true" />
        {pageCase && <span className="quick-bar__text">快速新增</span>}
        {unsaved > 0 && <span className="quick-button__count">{unsaved}</span>}
      </button>
      {open && (
        <Suspense fallback={<div className="sheet-backdrop" />}>
          <QuickCaptureSheet opener={button} pageCase={pageCase} onClose={close} onLeave={hide} />
        </Suspense>
      )}
    </div>
  )
}

export default QuickCaptureButton
