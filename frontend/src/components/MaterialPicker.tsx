import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { Link } from 'react-router'
import { errorMessage } from '../api/client.ts'
import type { Material } from '../api/types.ts'
import { newMaterialPath } from '../lib/materials.ts'
import ErrorText from './ErrorText.tsx'
import MaterialBrowser, { MaterialSummary } from './MaterialBrowser.tsx'

type Props = {
  onPick: (material: Material) => void | Promise<void>
  onClose: () => void
}

function MaterialPicker({ onPick, onClose }: Props) {
  const [busyId, setBusyId] = useState<number | null>(null)
  const [error, setError] = useState('')
  const closeButton = useRef<HTMLButtonElement>(null)
  const closeOnEscape = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      onClose()
    }
  })

  useEffect(() => {
    const opener = document.activeElement
    const listener = (event: KeyboardEvent) => closeOnEscape(event)
    closeButton.current?.focus()
    document.addEventListener('keydown', listener)
    return () => {
      document.removeEventListener('keydown', listener)
      if (opener instanceof HTMLElement) {
        opener.focus({ preventScroll: true })
      }
    }
  }, [])

  async function pick(material: Material) {
    setBusyId(material.id)
    setError('')
    try {
      await onPick(material)
      onClose()
    } catch (failure) {
      setError(errorMessage(failure))
      setBusyId(null)
    }
  }

  return (
    <>
      <button type="button" className="sheet-backdrop" aria-label="關閉材料庫" onClick={onClose} />
      <div className="sheet" role="dialog" aria-modal="true" aria-label="從材料庫帶入">
        <div className="sheet__header sheet__header--title">
          <h2 className="sheet__title">從材料庫帶入</h2>
          <button ref={closeButton} type="button" className="button button--secondary" onClick={onClose}>
            關閉
          </button>
        </div>
        <ErrorText message={error} />
        <MaterialBrowser
          empty={
            <>
              <p className="empty">材料庫還是空的。</p>
              <Link className="button button--secondary button--block" to={newMaterialPath}>
                新增材料
              </Link>
            </>
          }
          renderRow={(material) => (
            <button type="button" className="list__button material-row" disabled={busyId !== null} onClick={() => void pick(material)}>
              <MaterialSummary material={material} />
              {busyId === material.id && <span className="muted">帶入中…</span>}
            </button>
          )}
        />
      </div>
    </>
  )
}

export default MaterialPicker
