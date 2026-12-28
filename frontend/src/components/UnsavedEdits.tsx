import { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { guardLeaving } from '../lib/leaving.ts'
import { revealField, revealPanel } from '../lib/reveal.ts'
import { isUnsaved, UnsavedEditsContext, type UnsavedEdit, type UnsavedEditsRegistry } from '../lib/unsavedEdits.ts'

type Phase = 'ask' | 'saving' | 'failed' | 'saved'

type Purpose = 'send' | 'leave'

type Asking = { purpose: Purpose; go?: () => void; edits: RefObject<UnsavedEdit>[]; what: string; phase: Phase; failed?: UnsavedEdit }

const tabContent = '[data-tab-content]'

function named(edits: UnsavedEdit[]): string {
  return edits.map(({ what }) => `「${what}」`).join('、')
}

function textOf({ purpose, phase, what }: Asking, saveable: boolean): string {
  if (phase === 'saved') {
    return '已儲存。再按一次就能傳了。'
  }
  if (phase === 'failed') {
    return purpose === 'send' ? `${what}還沒存成，也還沒傳出去。先看看哪裡要改。` : `${what}還沒存成。先看看哪裡要改。`
  }
  if (purpose === 'send') {
    return `${what}改了還沒儲存。現在傳，對方看到的會是改之前的內容。`
  }
  return saveable ? `${what}還沒儲存。` : `${what}寫到一半，還沒送出。`
}

function leavesSite(): boolean {
  const link = document.activeElement?.closest<HTMLAnchorElement>('a[href]')
  return !link || /^https?:/.test(link.href)
}

function UnsavedEdits({ children, page = false }: { children: ReactNode; page?: boolean }) {
  const parent = useContext(UnsavedEditsContext)
  const edits = useRef(new Set<RefObject<UnsavedEdit>>())
  const opener = useRef<HTMLElement | null>(null)
  const main = useRef<HTMLButtonElement>(null)
  const [asking, setAsking] = useState<Asking | null>(null)
  const [ready, setReady] = useState<{ go: () => void } | null>(null)
  const phase = asking?.phase

  const dirtyOnes = useCallback(() => [...edits.current].filter(({ current }) => isUnsaved(current)), [])
  const pending = useCallback(() => dirtyOnes().map(({ current }) => current), [dirtyOnes])

  const open = useCallback((purpose: Purpose, asked: RefObject<UnsavedEdit>[], go?: () => void) => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setAsking({ purpose, go, edits: asked, what: named(asked.map(({ current }) => current)), phase: 'ask' })
  }, [])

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
      ask: (send) =>
        open(
          'send',
          dirtyOnes().filter(({ current }) => !current.notSent),
          send,
        ),
      askToLeave: (chosen, leave) =>
        open(
          'leave',
          dirtyOnes().filter(({ current }) => chosen.includes(current)),
          leave,
        ),
    }),
    [parent, pending, dirtyOnes, open],
  )

  useEffect(() => {
    if (!page) {
      return
    }
    const leaveGuard = guardLeaving((samePage, leave) => {
      const lost = dirtyOnes().filter(({ current }) => !samePage || current.element.current?.closest(tabContent))
      if (lost.length === 0) {
        return false
      }
      open('leave', lost, leave)
      return true
    }, () => dirtyOnes().length > 0)
    const warn = (event: BeforeUnloadEvent) => {
      if (dirtyOnes().length > 0 && leavesSite()) {
        event.preventDefault()
      }
    }
    window.addEventListener('beforeunload', warn)
    return () => {
      leaveGuard()
      window.removeEventListener('beforeunload', warn)
    }
  }, [page, dirtyOnes, open])

  useLayoutEffect(() => {
    if (phase && phase !== 'saving') {
      main.current?.focus({ preventScroll: true })
    }
  }, [phase])

  useEffect(() => ready?.go(), [ready])

  function close() {
    setAsking(null)
    opener.current?.focus({ preventScroll: true })
  }

  function leaveUnsaved({ go }: Asking) {
    setAsking(null)
    go?.()
  }

  async function saveAll(current: Asking) {
    setAsking({ ...current, phase: 'saving' })
    for (const edit of current.edits) {
      const latest = edit.current
      if (edits.current.has(edit) && isUnsaved(latest) && !(await latest.save?.())) {
        setAsking({ ...current, what: named([latest]), phase: 'failed', failed: latest })
        return
      }
    }
    if (current.go) {
      setAsking(null)
      setReady({ go: current.go })
    } else {
      setAsking({ ...current, phase: 'saved' })
    }
  }

  function backToEdit({ failed }: Asking) {
    setAsking(null)
    const form = failed?.element.current
    const field = form?.querySelector<HTMLElement>('[aria-invalid="true"], :invalid:not(form, fieldset)') ?? form?.querySelector<HTMLElement>('input, textarea')
    if (field) {
      revealField(field)
    } else {
      revealPanel(form)
    }
  }

  return (
    <UnsavedEditsContext value={registry}>
      {children}
      {asking &&
        createPortal(
          <>
            <div className="sheet-backdrop" aria-hidden="true" />
            <UnsavedSheet asking={asking} main={main} onClose={close} onBack={() => backToEdit(asking)} onSave={() => void saveAll(asking)} onLeave={() => leaveUnsaved(asking)} />
          </>,
          document.body,
        )}
    </UnsavedEditsContext>
  )
}

type SheetProps = { asking: Asking; main: RefObject<HTMLButtonElement | null>; onClose: () => void; onBack: () => void; onSave: () => void; onLeave: () => void }

function UnsavedSheet({ asking, main, onClose, onBack, onSave, onLeave }: SheetProps) {
  const { purpose, phase } = asking
  const [saveable] = useState(() => asking.edits.every(({ current }) => current.save))
  const saving = phase === 'saving'
  const leaving = purpose === 'leave'
  const save = (
    <button ref={main} type="button" className="button button--primary" disabled={saving} aria-busy={saving} onClick={onSave}>
      {saving ? '儲存中…' : leaving ? '儲存後離開' : '儲存後再傳'}
    </button>
  )
  return (
    <div
      className="sheet sheet--short"
      role="alertdialog"
      aria-modal="true"
      aria-label="還沒儲存"
      aria-describedby="unsaved-edits-text"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !saving) {
          onClose()
        }
      }}
    >
      <p id="unsaved-edits-text" role={phase === 'saved' ? 'status' : undefined}>
        {textOf(asking, saveable)}
      </p>
      {phase === 'saved' && (
        <button ref={main} type="button" className="button button--primary button--block" onClick={onClose}>
          知道了
        </button>
      )}
      {phase === 'failed' && (
        <button ref={main} type="button" className="button button--primary button--block" onClick={onBack}>
          回去改
        </button>
      )}
      {(phase === 'ask' || saving) && leaving && (
        <>
          {saveable && save}
          <div className="button-row button-row--split">
            <button type="button" className="button button--secondary" disabled={saving} onClick={onLeave}>
              不存
            </button>
            <button ref={saveable ? undefined : main} type="button" className={`button button--${saveable ? 'secondary' : 'primary'}`} disabled={saving} onClick={onClose}>
              留下
            </button>
          </div>
        </>
      )}
      {(phase === 'ask' || saving) && !leaving && (
        <div className="button-row button-row--split">
          <button type="button" className="button button--secondary" disabled={saving} onClick={onClose}>
            先不傳
          </button>
          {save}
        </div>
      )}
    </div>
  )
}

export default UnsavedEdits
