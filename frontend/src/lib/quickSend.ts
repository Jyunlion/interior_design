import { quickApi } from '../api/quick.ts'
import type { QuickRecord } from '../api/types.ts'
import { payeeTrade } from './crews.ts'
import type { ExpenseDraft } from './expenseDraft.ts'
import { todayInTaipei } from './format.ts'
import { isOnline, isRetryableStatus, uploadRetryDelays } from './network.ts'
import { deletePendingPhoto, loadPendingPhotos, type PendingPhoto } from './pendingPhotos.ts'
import { contentToSend, describeDraft, recordPath } from './quickContent.ts'
import { dropQuickDraft, listQuickDrafts, loadQuickDraft, opensInForm, photoIdsOf, photoScopeOf, saveQuickDraft, sendsByItself, withPhotoIds, type QuickDraft } from './quickDrafts.ts'
import { announceRecorded } from './recorded.ts'
import { currentLogin } from './sessionHint.ts'
import { casePageApi } from '../api/casePage.ts'
import { photosApi } from '../api/photos.ts'
import { photoUrl } from '../api/fileUrls.ts'
import { ApiError, errorMessage, isRetryableError } from '../api/request.ts'

class Refused extends Error {}
class NoLongerWanted extends Error {}

export type Saved = { caseName: string; detail: string; to: string }

type Keep = (change: Partial<QuickDraft>) => void

const keptPhotoChecks = 6
const keptPhotoCheckMs = 300

export async function keptPhotos({ id, photosWaiting }: Pick<QuickDraft, 'id' | 'photosWaiting'>): Promise<PendingPhoto[]> {
  for (let checks = 1; ; checks++) {
    const photos = await loadPendingPhotos(photoScopeOf(id))
    if (photos.length >= photosWaiting || checks === keptPhotoChecks) {
      return photos
    }
    await new Promise((resolve) => setTimeout(resolve, keptPhotoCheckMs))
  }
}

async function photoFile(id: number): Promise<File> {
  const response = await fetch(photoUrl(id), { credentials: 'same-origin' })
  if (!response.ok) {
    throw isRetryableStatus(response.status) ? new Error(`photo ${id} could not be read`) : new Refused('有照片讀不到，請按「繼續」移除後重新加入')
  }
  const blob = await response.blob()
  return new File([blob], `photo-${id}.jpg`, { type: blob.type || 'image/jpeg' })
}

export async function deliver(draft: QuickDraft, keep: Keep, wanted: () => boolean): Promise<Saved> {
  let current = draft
  const update: Keep = (change) => {
    current = { ...current, ...change }
    keep(change)
  }
  const upload = async (file: File) => {
    if (!wanted()) {
      throw new NoLongerWanted()
    }
    const photo = await photosApi.uploadPhoto(current.caseId, file)
    return { id: photo.id, photoCases: { ...current.photoCases, [photo.id]: current.caseId } }
  }

  if (current.photosWaiting > 0) {
    const photos = await keptPhotos(current)
    if (photos.length < current.photosWaiting) {
      if (!opensInForm(current.kind)) {
        throw new Refused('照片沒有留在這台裝置，請刪掉這筆再拍一次')
      }
      throw new Refused(`有 ${current.photosWaiting - photos.length} 張照片沒有留在這台裝置，請按「繼續」重新加入`)
    }
    for (const kept of photos) {
      const { id, photoCases } = await upload(kept.file)
      update({ value: withPhotoIds(current.value, [...photoIdsOf(current.value), id]), photoCases, photosWaiting: Math.max(current.photosWaiting - 1, 0) })
      await deletePendingPhoto(kept.id)
    }
  }
  for (const taken of photoIdsOf(current.value)) {
    if ((current.photoCases[taken] ?? current.caseId) !== current.caseId) {
      const { id, photoCases } = await upload(await photoFile(taken))
      update({ value: withPhotoIds(current.value, photoIdsOf(current.value).map((other) => (other === taken ? id : other))), photoCases })
    }
  }
  const expense = current.kind === 'expense' ? (current.value as ExpenseDraft) : null
  if (expense?.tradePending && expense.input.trade.trim() === '') {
    const trade = payeeTrade(await casePageApi.listCrewContacts(), expense.input.payee, '') ?? ''
    update({ value: { ...expense, input: { ...expense.input, trade }, tradePending: false } })
  }

  const content = contentToSend(current)
  if (!content) {
    throw new Refused('內容還沒填完，請按「繼續」補上')
  }
  if (!wanted()) {
    throw new NoLongerWanted()
  }
  return savedFrom(current, await quickApi.record(current.caseId, content))
}

function savedFrom(draft: QuickDraft, record: QuickRecord): Saved {
  if (record.changed) {
    throw new Refused('這筆先前已經存進系統了，後來改的內容沒有存。請到案件裡改那一筆，再刪掉這份')
  }
  return { caseName: draft.caseName, detail: describeDraft(draft, todayInTaipei(), record.addedToLog), to: recordPath(draft, record) }
}

export function refusalText(failure: unknown): string {
  if (failure instanceof Refused) {
    return failure.message
  }
  return failure instanceof ApiError && failure.status === 404 ? '這個案件已經不在了，請換一個案件再存' : errorMessage(failure)
}

export function mayWorkLater(failure: unknown): boolean {
  return !(failure instanceof Refused) && isRetryableError(failure)
}

export function canSendLater(): boolean {
  return typeof navigator !== 'undefined' && 'locks' in navigator
}

function lockName(draftId: string): string {
  return `quick-draft:${draftId}`
}

export function holdDraft(draftId: string): { held: Promise<void>; release: () => void } {
  if (!canSendLater()) {
    return { held: Promise.resolve(), release: () => undefined }
  }
  let release = () => {}
  const released = new Promise<void>((resolve) => {
    release = resolve
  })
  const held = new Promise<void>((resolve) => {
    void navigator.locks
      .request(lockName(draftId), () => {
        resolve()
        return released
      })
      .then(() => sendWaitingDrafts())
  })
  return { held, release }
}

export type QuickNotice = { draftId: string; caseName: string; detail: string; to: string; refused: string }

let notices: QuickNotice[] = []
let sendingId = ''
const listeners = new Set<() => void>()

function announce(change: () => void) {
  change()
  listeners.forEach((listener) => listener())
}

export function onQuickSend(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export const quickNotices = () => notices
export const sendingDraft = () => sendingId

export function clearQuickNotices(): void {
  announce(() => {
    notices = []
  })
}

function notify(notice: QuickNotice) {
  announce(() => {
    notices = [...notices.filter(({ draftId }) => draftId !== notice.draftId), notice]
  })
}

export function closeSaved(draft: QuickDraft, saved: Saved, tell: boolean): void {
  void dropQuickDraft(draft.id)
  announceRecorded(draft.caseId)
  if (tell) {
    notify({ draftId: draft.id, ...saved, refused: '' })
  }
}

export function closeRefused(draft: QuickDraft, failure: unknown): void {
  const refused = refusalText(failure)
  saveQuickDraft({ ...(loadQuickDraft(draft.id) ?? draft), refused })
  notify({ draftId: draft.id, caseName: draft.caseName, detail: '', to: '', refused })
}

export function sendAgain(draftId: string): void {
  const draft = loadQuickDraft(draftId)
  announce(() => {
    notices = notices.filter((notice) => notice.draftId !== draftId)
  })
  if (draft) {
    saveQuickDraft({ ...draft, pressed: { login: currentLogin() }, refused: '' })
    void sendWaitingDrafts()
  }
}

async function sendKept(draftId: string): Promise<boolean> {
  const kept = () => loadQuickDraft(draftId)
  const wanted = () => {
    const draft = kept()
    return draft !== null && sendsByItself(draft)
  }
  const draft = kept()
  if (!draft || !wanted()) {
    return true
  }
  announce(() => {
    sendingId = draftId
  })
  try {
    const saved = await deliver(
      draft,
      (change) => {
        const latest = kept()
        if (latest) {
          saveQuickDraft({ ...latest, ...change })
        }
      },
      wanted,
    )
    closeSaved(draft, saved, !draft.quiet)
  } catch (failure) {
    if (failure instanceof NoLongerWanted || (failure instanceof ApiError && failure.status === 401)) {
      return true
    }
    if (mayWorkLater(failure)) {
      return false
    }
    closeRefused(draft, failure)
  } finally {
    announce(() => {
      sendingId = ''
    })
  }
  return true
}

let running = false
let runAgain = false
let failures = 0
let retryTimer: ReturnType<typeof setTimeout> | undefined

function retryLater() {
  clearTimeout(retryTimer)
  if (isOnline()) {
    retryTimer = setTimeout(() => void sendWaitingDrafts(), uploadRetryDelays[Math.min(failures, uploadRetryDelays.length) - 1] * 4)
  }
}

export async function sendWaitingDrafts(): Promise<void> {
  if (running) {
    runAgain = true
    return
  }
  if (!canSendLater() || !isOnline()) {
    return
  }
  running = true
  try {
    do {
      runAgain = false
      const waiting = listQuickDrafts()
        .filter(sendsByItself)
        .sort((a, b) => Number(a.id) - Number(b.id))
      for (const { id } of waiting) {
        const settled = await navigator.locks.request(lockName(id), { ifAvailable: true }, (lock) => (lock ? sendKept(id) : true))
        failures = settled ? 0 : failures + 1
        if (!settled) {
          retryLater()
          return
        }
      }
    } while (runAgain)
  } finally {
    running = false
  }
}
