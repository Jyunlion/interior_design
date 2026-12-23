import { useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { revealPanel } from '../lib/reveal.ts'
import { UnsavedEditsContext, type UnsavedEdit, type UnsavedEditsRegistry } from '../lib/unsavedEdits.ts'

type Phase = 'ask' | 'saving' | 'failed' | 'saved'

type Asking = { send?: () => void; what: string; phase: Phase; failed?: UnsavedEdit }

const texts: Record<Exclude<Phase, 'saving'>, (what: string) => string> = {
  ask: (what) => `${what}改了還沒儲存。現在傳，對方看到的會是改之前的內容。`,
  failed: (what) => `${what}還沒存成，也還沒傳出去。先看看哪裡要改。`,
  saved: () => '已儲存。再按一次就能傳了。',
}

function named(edits: UnsavedEdit[]): string {
  return edits.map(({ what }) => `「${what}」`).join('、')
}

function UnsavedEdits({ children }: { children: ReactNode }) {
  const parent = useContext(UnsavedEditsContext)
  const edits = useRef(new Set<RefObject<UnsavedEdit>>())
  const opener = useRef<HTMLElement | null>(null)
  const main = useRef<HTMLButtonElement>(null)
  const [asking, setAsking] = useState<Asking | null>(null)
  const [ready, setReady] = useState<{ send: () => void } | null>(null)
  const phase = asking?.phase

  const pending = useCallback(() => [...edits.current].map(({ current }) => current).filter(({ dirty }) => dirty), [])

  const registry = useMemo<UnsavedEditsRegistry>(
    () => ({
      add: (edit) => {
        const own = edits.current
        own.add(edit)
        const leaveParent = parent?.add(edit)
        return () => {
          own.delete(edit)
          leaveParent?.()
        }
      },
      pending,
      ask: (send) => {
        opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
        setAsking({ send, what: named(pending()), phase: 'ask' })
      },
    }),
    [parent, pending],
  )

  useEffect(() => {
    if (phase && phase !== 'saving') {
      main.current?.focus({ preventScroll: true })
    }
  }, [phase])

  useEffect(() => ready?.send(), [ready])

  function close() {
    setAsking(null)
    opener.current?.focus({ preventScroll: true })
  }

  async function saveAll(current: Asking) {
    setAsking({ ...current, phase: 'saving' })
    for (const edit of pending()) {
      if (!(await edit.save())) {
        setAsking({ ...current, what: named([edit]), phase: 'failed', failed: edit })
        return
      }
    }
    if (current.send) {
      setAsking(null)
      setReady({ send: current.send })
    } else {
      setAsking({ ...current, phase: 'saved' })
    }
  }

  function backToEdit({ failed }: Asking) {
    setAsking(null)
    const form = failed?.element.current
    revealPanel(form)
    form?.querySelector<HTMLElement>('[aria-invalid="true"], input, textarea')?.focus({ preventScroll: true })
  }

  return (
    <UnsavedEditsContext value={registry}>
      {children}
      {asking &&
        createPortal(
          <>
            <div className="sheet-backdrop" aria-hidden="true" />
            <div
              className="sheet sheet--short"
              role="alertdialog"
              aria-modal="true"
              aria-label="還沒儲存"
              aria-describedby="unsaved-edits-text"
              onKeyDown={(event) => {
                if (event.key === 'Escape' && phase !== 'saving') {
                  close()
                }
              }}
            >
              <p id="unsaved-edits-text" role={phase === 'saved' ? 'status' : undefined}>
                {texts[asking.phase === 'saving' ? 'ask' : asking.phase](asking.what)}
              </p>
              {asking.phase === 'saved' && (
                <button ref={main} type="button" className="button button--primary button--block" onClick={close}>
                  知道了
                </button>
              )}
              {asking.phase === 'failed' && (
                <button ref={main} type="button" className="button button--primary button--block" onClick={() => backToEdit(asking)}>
                  回去改
                </button>
              )}
              {(asking.phase === 'ask' || asking.phase === 'saving') && (
                <div className="button-row button-row--split">
                  <button type="button" className="button button--secondary" disabled={asking.phase === 'saving'} onClick={close}>
                    先不傳
                  </button>
                  <button ref={main} type="button" className="button button--primary" disabled={asking.phase === 'saving'} aria-busy={asking.phase === 'saving'} onClick={() => void saveAll(asking)}>
                    {asking.phase === 'saving' ? '儲存中…' : '儲存後再傳'}
                  </button>
                </div>
              )}
            </div>
          </>,
          document.body,
        )}
    </UnsavedEditsContext>
  )
}

export default UnsavedEdits
