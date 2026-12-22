import { useState } from 'react'
import { Link } from 'react-router'
import { errorMessage, materialsApi } from '../../api/client.ts'
import type { SavedMaterial } from '../../api/types.ts'
import { materialPath } from '../../lib/materials.ts'
import '../../styles/materials.css'
import ErrorText from '../ErrorText.tsx'

function SaveToLibrary({ selectionId, title }: { selectionId: number; title: string }) {
  const [saved, setSaved] = useState<SavedMaterial | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function save() {
    setBusy(true)
    setError('')
    try {
      setSaved(await materialsApi.saveSelection(selectionId))
    } catch (failure) {
      setError(errorMessage(failure))
    }
    setBusy(false)
  }

  if (saved) {
    return (
      <p className="selection-library" role="status">
        <span>{saved.created ? '✓ 已存到材料庫' : '材料庫已經有這項'}</span>
        <Link className="button button--quiet button--small" to={materialPath(saved.material.id)}>
          {saved.created ? '補廠商和價格' : '去看'}
        </Link>
      </p>
    )
  }
  return (
    <>
      <button type="button" className="button button--quiet button--small" aria-label={`存到材料庫：${title}`} disabled={busy} onClick={() => void save()}>
        存到材料庫
      </button>
      <ErrorText message={error} />
    </>
  )
}

export default SaveToLibrary
