import { type ReactNode, useContext, useMemo } from 'react'
import { UnsavedEditsContext, type UnsavedEditsRegistry } from '../lib/unsavedEdits.ts'
import type { RowEditors, RowKey } from '../lib/useRowEditors.ts'
import '../styles/row-editor.css'

type Props = { rows: RowEditors; row: RowKey; children: ReactNode }

const texts = {
  saving: () => '儲存中…',
  saved: (what: string) => `✓ 已儲存${what}`,
  undone: (what: string) => `${what}已改回原來的內容`,
  failed: (what: string) => `${what}還沒改回來，請再試一次`,
}

const outsideAnyPage: UnsavedEditsRegistry = { add: () => () => undefined, pending: () => [], ask: (send) => send?.(), askToLeave: (_, leave) => leave() }

function RowEditor({ rows, row, children }: Props) {
  const page = useContext(UnsavedEditsContext) ?? outsideAnyPage
  const { hold, kept } = rows
  const registry = useMemo<UnsavedEditsRegistry>(
    () => ({
      ...page,
      add: (edit) => {
        const releases = [hold(row, edit), page.add(edit)]
        return () => releases.forEach((release) => release())
      },
    }),
    [page, hold, row],
  )
  return (
    <div ref={(element) => rows.place(row, element)} className="row-editor">
      {kept?.at === row && (
        <div className="row-editor__saved" role="status">
          <span>{texts[kept.phase](kept.what)}</span>
          {kept.undo && (kept.phase === 'saved' || kept.phase === 'failed') && (
            <button type="button" className="button button--quiet button--small" aria-label={`復原${kept.what}`} onClick={() => void rows.undo()}>
              復原
            </button>
          )}
        </div>
      )}
      {rows.isOpen(row) && (
        <>
          {rows.isUnsaved(row) && (
            <p className="row-editor__unsaved" role="status">
              還沒存
            </p>
          )}
          <UnsavedEditsContext value={registry}>{children}</UnsavedEditsContext>
        </>
      )}
    </div>
  )
}

export default RowEditor
