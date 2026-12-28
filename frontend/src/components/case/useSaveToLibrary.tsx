import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import type { SavedMaterial } from '../../api/types.ts'
import { materialPath } from '../../lib/materials.ts'
import '../../styles/materials.css'
import ErrorText from '../ErrorText.tsx'
import { errorMessage } from '../../api/request.ts'

type Library = { action: { label: string; onSelect: () => void } | null; busy: boolean; result: ReactNode }

export function useSaveToLibrary(save: () => Promise<SavedMaterial>): Library {
  const [saved, setSaved] = useState<SavedMaterial | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function handleSave() {
    setBusy(true)
    setError('')
    try {
      setSaved(await save())
    } catch (failure) {
      setError(errorMessage(failure))
    }
    setBusy(false)
  }

  if (saved) {
    return {
      action: null,
      busy,
      result: (
        <p className="selection-library" role="status">
          <span>{saved.created ? '✓ 已存到材料庫' : '材料庫已經有這項'}</span>
          <Link className="button button--quiet button--small" to={materialPath(saved.material.id)}>
            {saved.created ? '補廠商和價格' : '去看'}
          </Link>
        </p>
      ),
    }
  }
  return { action: busy ? null : { label: '存到材料庫', onSelect: () => void handleSave() }, busy, result: <ErrorText message={error} /> }
}
