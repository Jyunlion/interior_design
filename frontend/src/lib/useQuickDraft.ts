import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { KeptForm } from './keptForm.ts'
import { isOnline } from './network.ts'
import { loadQuickDraft, photoScopeOf, saveQuickDraft, type QuickDraft } from './quickDrafts.ts'
import { canSendLater, closeRefused, closeSaved, deliver, holdDraft, keptPhotos, mayWorkLater, refusalText, type Saved } from './quickSend.ts'
import { currentLogin } from './sessionHint.ts'
import { useLatestCallback } from './useLatestCallback.ts'
import { photosApi } from '../api/photos.ts'

export type QuickPhase = 'editing' | 'photos' | 'offline' | 'saving'

export type QuickOutcome = { saved: Saved } | { queued: QuickDraft } | { refused: string } | null

export type QuickDraftForm = {
  keptAs: <T extends object>() => KeptForm<T>
  phase: QuickPhase
  save: () => Promise<QuickOutcome>
}

function nextNetworkChange(name: 'online' | 'offline'): Promise<void> {
  return new Promise((resolve) => window.addEventListener(name, () => resolve(), { once: true }))
}

async function safeToLeave(draft: QuickDraft): Promise<boolean> {
  if (!canSendLater() || currentLogin() === null || !loadQuickDraft(draft.id)?.pressed) {
    return false
  }
  return draft.photosWaiting === 0 || (await keptPhotos(draft)).length >= draft.photosWaiting
}

export function useQuickDraft(draft: QuickDraft, target: { id: number; name: string }, files: File[]): QuickDraftForm {
  const current = useRef(draft)
  const closed = useRef(false)
  const pressing = useRef(false)
  const delivering = useRef(false)
  const photosSettled = useRef<() => void>(() => undefined)
  const lock = useRef<ReturnType<typeof holdDraft> | null>(null)
  const [phase, setPhase] = useState<QuickPhase>('editing')

  const write = useCallback((change: Partial<QuickDraft>) => {
    current.current = { ...current.current, ...change }
    saveQuickDraft(current.current)
  }, [])

  const edit = useCallback(
    (change: Partial<QuickDraft>) => {
      if (closed.current) {
        return
      }
      const differs = JSON.stringify({ ...current.current, ...change }) !== JSON.stringify(current.current)
      write(differs && !pressing.current ? { ...change, pressed: null } : change)
      if (current.current.photosWaiting === 0) {
        photosSettled.current()
      }
    },
    [write],
  )

  useEffect(() => {
    closed.current = false
    const holding = holdDraft(draft.id)
    lock.current = holding
    return () => {
      closed.current = true
      if (!delivering.current) {
        holding.release()
      }
    }
  }, [draft.id])

  useEffect(() => edit({ caseId: target.id, caseName: target.name }), [edit, target.id, target.name])

  const upload = useLatestCallback(async (file: File) => {
    const caseId = target.id
    const photo = await photosApi.uploadPhoto(caseId, file)
    edit({ photoCases: { ...current.current.photoCases, [photo.id]: caseId } })
    return photo
  })

  const kept = useMemo<KeptForm<Record<string, unknown>>>(
    () => ({
      initial: draft.value,
      keep: (value, photosWaiting = 0) => edit({ value, photosWaiting }),
      photos: { upload, persistKey: photoScopeOf(draft.id), initialFiles: files, markup: true, saveFirst: true },
      waiting: Math.max(files.length, draft.photosWaiting),
    }),
    [draft, files, upload, edit],
  )

  async function readyToSend(): Promise<boolean> {
    while (!closed.current) {
      if (!isOnline()) {
        if (await safeToLeave(current.current)) {
          return false
        }
        setPhase('offline')
        await nextNetworkChange('online')
      } else if (current.current.photosWaiting > 0) {
        setPhase('photos')
        await Promise.race([
          new Promise<void>((resolve) => {
            photosSettled.current = resolve
          }),
          nextNetworkChange('offline'),
        ])
      } else {
        return true
      }
    }
    return false
  }

  async function save(): Promise<QuickOutcome> {
    pressing.current = true
    write({ pressed: { login: currentLogin() }, refused: '' })
    const ready = await readyToSend()
    if (closed.current) {
      return null
    }
    if (!ready) {
      return { queued: current.current }
    }
    setPhase('saving')
    delivering.current = true
    await lock.current?.held
    try {
      const saved = await deliver(current.current, write, () => true)
      const away = closed.current
      closed.current = true
      closeSaved(current.current, saved, away)
      return away ? null : { saved }
    } catch (failure) {
      const later = mayWorkLater(failure) && (await safeToLeave(current.current))
      if (closed.current) {
        if (!later) {
          closeRefused(current.current, failure)
        }
        return null
      }
      if (later) {
        return { queued: current.current }
      }
      write({ pressed: null })
      return { refused: refusalText(failure) }
    } finally {
      pressing.current = false
      delivering.current = false
      setPhase('editing')
      if (closed.current) {
        lock.current?.release()
      }
    }
  }

  return { keptAs: <T extends object>() => kept as unknown as KeptForm<T>, phase, save }
}
