import { useCallback, useEffect, useMemo, useRef } from 'react'
import { api, photoUrl } from '../api/client.ts'
import type { KeptForm } from './keptForm.ts'
import { photoScopeOf, saveQuickDraft, type QuickDraft } from './quickDrafts.ts'
import { useLatestCallback } from './useLatestCallback.ts'

export type QuickDraftForm = {
  keptAs: <T extends object>() => KeptForm<T>
  photosFor: (caseId: number, photoIds: number[]) => Promise<number[]>
  finish: () => void
}

async function photoFile(id: number): Promise<File> {
  const response = await fetch(photoUrl(id), { credentials: 'same-origin' })
  if (!response.ok) {
    throw new Error(`photo ${id} could not be read`)
  }
  const blob = await response.blob()
  return new File([blob], `photo-${id}.jpg`, { type: blob.type || 'image/jpeg' })
}

export function useQuickDraft(draft: QuickDraft, target: { id: number; name: string }, files: File[]): QuickDraftForm {
  const current = useRef(draft)
  const finished = useRef(false)

  const write = useCallback((change: Partial<QuickDraft>) => {
    current.current = { ...current.current, ...change }
    if (!finished.current) {
      saveQuickDraft(current.current)
    }
  }, [])

  useEffect(() => write({ caseId: target.id, caseName: target.name }), [write, target.id, target.name])

  const rememberPhoto = useCallback(
    (photoId: number, caseId: number) => write({ photoCases: { ...current.current.photoCases, [photoId]: caseId } }),
    [write],
  )

  const upload = useLatestCallback(async (file: File) => {
    const caseId = target.id
    const photo = await api.uploadPhoto(caseId, file)
    rememberPhoto(photo.id, caseId)
    return photo
  })

  const photosFor = useCallback(
    async (caseId: number, photoIds: number[]) => {
      const moved: number[] = []
      for (const id of photoIds) {
        const taken = current.current.photoCases[id]
        if (taken === undefined || taken === caseId) {
          moved.push(id)
        } else {
          const photo = await api.uploadPhoto(caseId, await photoFile(id))
          rememberPhoto(photo.id, caseId)
          moved.push(photo.id)
        }
      }
      return moved
    },
    [rememberPhoto],
  )

  const finish = useCallback(() => {
    finished.current = true
  }, [])

  const kept = useMemo<KeptForm<Record<string, unknown>>>(
    () => ({
      initial: draft.value,
      keep: (value, photosWaiting = 0) => write({ value, photosWaiting }),
      photos: { upload, persistKey: photoScopeOf(draft.id), initialFiles: files, markup: true },
      waiting: Math.max(files.length, draft.photosWaiting),
    }),
    [draft, files, upload, write],
  )

  return { keptAs: <T extends object>() => kept as unknown as KeptForm<T>, photosFor, finish }
}
