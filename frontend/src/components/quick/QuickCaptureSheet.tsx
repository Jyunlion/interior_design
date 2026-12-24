import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router'
import { focusIsLost, focusRegion } from '../../lib/focus.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { newQuickDraft, type QuickDraft, type QuickKind } from '../../lib/quickDrafts.ts'
import { useKeyboardInset } from '../../lib/useKeyboardInset.ts'
import { useQuickCases } from '../../lib/useQuickCases.ts'
import LoadRetryNotice from '../LoadRetryNotice.tsx'
import QuickCaseBar from './QuickCaseBar.tsx'
import QuickMenu from './QuickMenu.tsx'
import QuickStep, { type QuickRecord } from './QuickStep.tsx'
import '../../styles/quick-capture.css'

export type QuickCaptureSheetProps = {
  opener: RefObject<HTMLElement | null>
  pageCase?: { id: number; name: string }
  onClose: () => void
  onLeave: () => void
}

type Step = { draft: QuickDraft; files: File[] }

const titles: Record<QuickKind, string> = { log: '記日誌', expense: '記支出', todo: '加待辦', punch: '記缺失' }

function useModalFocus(sheet: RefObject<HTMLElement | null>, opener: RefObject<HTMLElement | null>, content: unknown) {
  useEffect(() => {
    const page = document.getElementById('root')
    const button = opener.current
    page?.setAttribute('inert', '')
    document.body.style.overflow = 'hidden'
    return () => {
      page?.removeAttribute('inert')
      document.body.style.overflow = ''
      button?.focus({ preventScroll: true })
    }
  }, [opener])

  useEffect(() => {
    if (focusIsLost() || !sheet.current?.contains(document.activeElement)) {
      focusRegion(sheet.current)
    }
  }, [sheet, content])
}

function QuickCaptureSheet({ opener, pageCase, onClose, onLeave }: QuickCaptureSheetProps) {
  const [today] = useState(todayInTaipei)
  const { cases, chosen, phase, choose, reload } = useQuickCases(pageCase)
  const [step, setStep] = useState<Step | null>(null)
  const [record, setRecord] = useState<QuickRecord | null>(null)
  const [picking, setPicking] = useState(false)
  const sheet = useRef<HTMLDivElement>(null)
  const target = chosen ?? (step && { id: step.draft.caseId, name: step.draft.caseName, today: '' }) ?? undefined
  useKeyboardInset(sheet)
  useModalFocus(sheet, opener, record ?? step)

  function show(next: Step | null) {
    setStep(next)
    setRecord(null)
    setPicking(false)
    sheet.current?.scrollTo?.(0, 0)
  }

  function start(kind: QuickKind, files: File[] = []) {
    if (chosen) {
      show({ draft: newQuickDraft(kind, chosen, today), files })
    }
  }

  function closeOnEscape(event: KeyboardEvent<HTMLElement>) {
    const inside = event.target instanceof Element && event.target.closest('[role="dialog"]') === sheet.current
    if (event.key === 'Escape' && !event.nativeEvent.isComposing && inside) {
      onClose()
    }
  }

  const title = step && !record ? titles[step.draft.kind] : '快速新增'
  const noCases = cases.length === 0 && phase !== 'loading'

  return createPortal(
    <>
      <button type="button" className="sheet-backdrop" aria-label="關閉快速新增" tabIndex={-1} onClick={onClose} />
      <div ref={sheet} className="sheet quick" role="dialog" aria-modal="true" aria-label={title} onKeyDown={closeOnEscape}>
        <div className="quick__head">
          {step && !record && (
            <button type="button" className="page-header__back" aria-label="回到快速新增" onClick={() => show(null)}>
              ‹
            </button>
          )}
          <h2 className="sheet__title">{title}</h2>
          <button type="button" className="button button--quiet button--small quick__close" onClick={onClose}>
            關閉
          </button>
        </div>
        {record ? (
          <div className="quick-done">
            <div role="status">
              <p className="quick-done__case">✓ 已存到 {record.caseName}</p>
              <p className="muted">{record.detail}</p>
            </div>
            <div className="button-row button-row--split">
              <Link className="button button--secondary" to={record.to} replace onClick={onLeave}>
                看這筆
              </Link>
              <button type="button" className="button button--primary" onClick={() => show(null)}>
                再記一筆
              </button>
            </div>
          </div>
        ) : noCases ? (
          <>
            {phase === 'failed' ? <LoadRetryNotice text="案件沒載入。" onRetry={reload} /> : <p className="empty">先新增案件，才能記日誌、支出和待辦。</p>}
            <Link className="button button--primary button--block" to="/cases/new" replace>
              新增案件
            </Link>
          </>
        ) : (
          <>
            <QuickCaseBar
              cases={cases}
              chosen={target}
              picking={picking}
              shortcuts={!step && !pageCase}
              onPicking={setPicking}
              onChoose={(caseId) => {
                choose(caseId)
                setPicking(false)
              }}
            />
            <div className="quick__body" hidden={picking}>
              {step && target ? (
                <QuickStep key={step.draft.id} draft={step.draft} files={step.files} target={target} today={today} onSaved={setRecord} />
              ) : (
                <QuickMenu
                  caseId={chosen?.id}
                  today={today}
                  onStart={start}
                  onContinue={(draft) => {
                    choose(draft.caseId)
                    show({ draft, files: [] })
                  }}
                />
              )}
            </div>
          </>
        )}
      </div>
    </>,
    document.body,
  )
}

export default QuickCaptureSheet
