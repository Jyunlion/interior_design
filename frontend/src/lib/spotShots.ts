import { quickApi } from '../api/quick.ts'
import { todayInTaipei } from './format.ts'
import { savePendingPhoto } from './pendingPhotos.ts'
import type { SpotDraft } from './photoSpots.ts'
import { contentToSend } from './quickContent.ts'
import { dropQuickDraft, loadQuickDraft, newQuickDraft, photoScopeOf, saveQuickDraft, type QuickDraft } from './quickDrafts.ts'
import { canSendLater, sendWaitingDrafts } from './quickSend.ts'
import { announceRecorded } from './recorded.ts'
import { currentLogin } from './sessionHint.ts'
import { photosApi } from '../api/photos.ts'

type Target = { id: number; name: string }

export type Shot = { file: File; day: string }

export function takeShot(file: File): Shot {
  return { file, day: todayInTaipei() }
}

async function keepOnPhone(draft: QuickDraft, file: File): Promise<boolean> {
  if (!canSendLater() || currentLogin() === null || (await savePendingPhoto(photoScopeOf(draft.id), file.name, file)) === null) {
    return false
  }
  saveQuickDraft({ ...draft, photosWaiting: 1 })
  if (loadQuickDraft(draft.id) === null) {
    await dropQuickDraft(draft.id)
    return false
  }
  void sendWaitingDrafts()
  return true
}

export function shotKeeper(target: Target, spot: { id: number; name: string }, { file, day }: Shot): () => Promise<void> {
  const draft: QuickDraft = { ...newQuickDraft('spot', target, day), pressed: { login: currentLogin() } }
  const value: SpotDraft = { spotId: spot.id, name: spot.name, photoIds: [] }
  return async () => {
    if (value.photoIds.length === 0 && (await keepOnPhone({ ...draft, value }, file))) {
      return
    }
    if (value.photoIds.length === 0) {
      value.photoIds = [(await photosApi.uploadPhoto(target.id, file)).id]
    }
    const content = contentToSend({ ...draft, value })
    if (content) {
      await quickApi.record(target.id, content)
      announceRecorded(target.id)
    }
  }
}
