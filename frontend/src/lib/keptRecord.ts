import { quickApi } from '../api/quick.ts'
import { todayInTaipei } from './format.ts'
import { savePendingPhoto } from './pendingPhotos.ts'
import { contentToSend } from './quickContent.ts'
import { dropQuickDraft, loadQuickDraft, newQuickDraft, photoIdsOf, photoScopeOf, saveQuickDraft, withPhotoIds, type QuickDraft, type QuickKind } from './quickDrafts.ts'
import { canSendLater, holdDraft } from './quickSend.ts'
import { announceRecorded } from './recorded.ts'
import { currentLogin } from './sessionHint.ts'
import { photosApi } from '../api/photos.ts'

type Value = Record<string, unknown>

export type KeptRecord = { onPhone: boolean; change: (value: Value) => void; addPhoto: (photo: File) => Promise<boolean>; finish: () => Promise<void>; drop: () => Promise<void> }

async function savePhotos(draft: QuickDraft, files: File[]): Promise<boolean> {
  for (const file of files) {
    if ((await savePendingPhoto(photoScopeOf(draft.id), file.name, file)) === null) {
      return false
    }
  }
  return true
}

async function keepOnPhone(draft: QuickDraft, files: File[]): Promise<KeptRecord | null> {
  if (!canSendLater() || currentLogin() === null) {
    return null
  }
  const hold = holdDraft(draft.id)
  await hold.held
  if (await savePhotos(draft, files)) {
    saveQuickDraft({ ...draft, photosWaiting: files.length })
  }
  if (loadQuickDraft(draft.id) === null) {
    await dropQuickDraft(draft.id)
    hold.release()
    return null
  }
  return recordOnPhone(draft.id, hold.release)
}

function recordOnPhone(draftId: string, release: () => void): KeptRecord {
  return {
    onPhone: true,
    change: (value) => {
      const latest = loadQuickDraft(draftId)
      if (latest) {
        saveQuickDraft({ ...latest, value })
      }
    },
    addPhoto: async (photo) => {
      if ((await savePendingPhoto(photoScopeOf(draftId), photo.name, photo)) === null) {
        return false
      }
      const latest = loadQuickDraft(draftId)
      if (latest) {
        saveQuickDraft({ ...latest, photosWaiting: latest.photosWaiting + 1 })
      }
      return latest !== null
    },
    finish: async () => release(),
    drop: async () => {
      await dropQuickDraft(draftId)
      release()
    },
  }
}

export async function resumeRecord(draftId: string): Promise<KeptRecord | null> {
  const hold = holdDraft(draftId)
  await hold.held
  const waiting = loadQuickDraft(draftId)
  if (!waiting || photoIdsOf(waiting.value).length > 0) {
    hold.release()
    return null
  }
  return recordOnPhone(draftId, hold.release)
}

function sendOnFinish(draft: QuickDraft, chosen: File[]): KeptRecord {
  const files = [...chosen]
  const photoIds: number[] = []
  let value = draft.value
  let sent = false
  return {
    onPhone: false,
    change: (next) => {
      value = next
    },
    addPhoto: async (photo) => {
      files.push(photo)
      return true
    },
    finish: async () => {
      if (sent) {
        return
      }
      while (photoIds.length < files.length) {
        photoIds.push((await photosApi.uploadPhoto(draft.caseId, files[photoIds.length])).id)
      }
      const content = contentToSend({ ...draft, value: files.length > 0 ? withPhotoIds(value, photoIds) : value })
      if (content) {
        await quickApi.record(draft.caseId, content)
        sent = true
        announceRecorded(draft.caseId)
      }
    },
    drop: async () => {
      sent = true
    },
  }
}

export async function keepRecord(kind: QuickKind, target: { id: number; name: string }, value: Value, files: File[] = []): Promise<KeptRecord> {
  const draft: QuickDraft = { ...newQuickDraft(kind, target, todayInTaipei()), value, pressed: { login: currentLogin() }, quiet: true }
  return (await keepOnPhone(draft, files)) ?? sendOnFinish(draft, files)
}
