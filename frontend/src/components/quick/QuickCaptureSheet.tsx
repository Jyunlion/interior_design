import { useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { Link, useNavigate } from 'react-router'
import { todayInTaipei } from '../../lib/format.ts'
import { newPhotoPath } from '../../lib/caseDimensions.ts'
import { handOverPhoto } from '../../lib/measureHandoff.ts'
import { lastCaseKey } from '../../lib/quickDraftKeys.ts'
import { newQuickDraft, quickKinds, type QuickDraft, type QuickKind } from '../../lib/quickDrafts.ts'
import { useKeyboardInset } from '../../lib/useKeyboardInset.ts'
import { useModalFocus } from '../../lib/useModalFocus.ts'
import { useQuickCases } from '../../lib/useQuickCases.ts'
import ErrorText from '../ErrorText.tsx'
import LoadRetryNotice from '../LoadRetryNotice.tsx'
import QuickCaseBar from './QuickCaseBar.tsx'
import QuickMenu from './QuickMenu.tsx'
import QuickStep, { type QuickRecord } from './QuickStep.tsx'
import UnsavedDrafts from './UnsavedDrafts.tsx'
import '../../styles/quick-capture.css'
import { errorMessage } from '../../api/request.ts'
import { store } from '../../lib/deviceStore.ts'

export type QuickCaptureSheetProps = {
  opener: RefObject<HTMLElement | null>
  pageCase?: { id: number; name: string }
  start?: QuickDraft
  onClose: () => void
  onLeave: () => void
}

type Step = { draft: QuickDraft; files: File[] }

const titles: Record<QuickKind, string> = { ...quickKinds, log: '記日誌', expense: '記支出', todo: '加待辦', punch: '記缺失' }

function QuickCaptureSheet({ opener, pageCase, start: unfinished, onClose, onLeave }: QuickCaptureSheetProps) {
  const [today] = useState(todayInTaipei)
  const { cases, chosen, phase, choose, reload } = useQuickCases(pageCase)
  const [step, setStep] = useState<Step | null>(unfinished ? { draft: unfinished, files: [] } : null)
  const [record, setRecord] = useState<QuickRecord | null>(null)
  const [picking, setPicking] = useState(false)
  const [error, setError] = useState('')
  const navigate = useNavigate()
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

  function continueDraft(draft: QuickDraft) {
    choose(draft.caseId)
    show({ draft, files: [] })
  }

  async function measure(photo: File) {
    if (!chosen) {
      return
    }
    setError('')
    try {
      await handOverPhoto(chosen, photo)
    } catch (failure) {
      setError(errorMessage(failure))
      return
    }
    store(lastCaseKey, { id: chosen.id })
    onLeave()
    void navigate(newPhotoPath(chosen.id), { replace: true })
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
              <p className={`quick-done__case${record.to ? '' : ' quick-done__case--waiting'}`}>{record.to ? `✓ 已存到 ${record.caseName}` : `先記在手機，連上網路就自動存到 ${record.caseName}`}</p>
              <p className="muted">{record.detail}</p>
            </div>
            <div className="button-row button-row--split">
              {record.to && (
                <Link className="button button--secondary" to={record.to} replace onClick={onLeave}>
                  看這筆
                </Link>
              )}
              <button type="button" className="button button--primary" onClick={() => show(null)}>
                再記一筆
              </button>
            </div>
          </div>
        ) : noCases && !step ? (
          <>
            <UnsavedDrafts today={today} onContinue={continueDraft} />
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
                <QuickStep key={step.draft.id} draft={step.draft} files={step.files} target={target} onSaved={setRecord} />
              ) : (
                <QuickMenu
                  chosen={chosen}
                  today={today}
                  onStart={start}
                  onMeasure={(photo) => void measure(photo)}
                  onContinue={continueDraft}
                />
              )}
              <ErrorText message={error} reveal />
            </div>
          </>
        )}
      </div>
    </>,
    document.body,
  )
}

export default QuickCaptureSheet
