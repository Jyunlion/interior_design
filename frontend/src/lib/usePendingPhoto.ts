import { useEffect, useState } from 'react'
import { loadPendingPhotos } from './pendingPhotos.ts'
import { photoScopeOf } from './quickDrafts.ts'

export function usePendingPhoto(draftId: string | undefined): string {
  const [shown, setShown] = useState({ draftId: '', url: '' })

  useEffect(() => {
    if (!draftId) {
      return
    }
    let active = true
    let url = ''
    void loadPendingPhotos(photoScopeOf(draftId)).then(([photo]) => {
      if (active && photo) {
        url = URL.createObjectURL(photo.file)
        setShown({ draftId, url })
      }
    })
    return () => {
      active = false
      if (url) {
        URL.revokeObjectURL(url)
      }
    }
  }, [draftId])

  return shown.draftId === draftId ? shown.url : ''
}
