import type { SavedMaterial } from '../../api/types.ts'
import { useSaveToLibrary } from './useSaveToLibrary.tsx'

function SaveToLibrary({ save, title }: { save: () => Promise<SavedMaterial>; title: string }) {
  const { action, busy, result } = useSaveToLibrary(save)
  return (
    <>
      {(action || busy) && (
        <button type="button" className="button button--quiet button--small" aria-label={`存到材料庫：${title}`} disabled={busy} onClick={action?.onSelect}>
          存到材料庫
        </button>
      )}
      {result}
    </>
  )
}

export default SaveToLibrary
