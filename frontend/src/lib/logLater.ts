import type { SiteLogInput } from '../api/types.ts'
import { movePendingPhotos } from './pendingPhotos.ts'
import { loadQuickDraft, newQuickDraft, photoScopeOf, saveQuickDraft } from './quickDrafts.ts'
import { canSendLater } from './quickSend.ts'
import { currentLogin } from './sessionHint.ts'

type Waiting = { target: { id: number; name: string }; key: string; input: SiteLogInput; photosWaiting: number; photoScope: string }

export async function sendLogLater({ target, key, input, photosWaiting, photoScope }: Waiting): Promise<boolean> {
  const login = currentLogin()
  if (!canSendLater() || login === null) {
    return false
  }
  const { logDate, ...value } = input
  const draft = newQuickDraft('log', target, logDate)
  const ownScope = photoScopeOf(draft.id)
  if (photosWaiting > 0 && (await movePendingPhotos(photoScope, ownScope)) < photosWaiting) {
    await movePendingPhotos(ownScope, photoScope)
    return false
  }
  saveQuickDraft({ ...draft, key, value, photosWaiting, pressed: { login } })
  if (loadQuickDraft(draft.id)) {
    return true
  }
  await movePendingPhotos(ownScope, photoScope)
  return false
}
