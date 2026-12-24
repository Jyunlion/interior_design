import { keptAnswers, keptPhotos } from '../offline/names.ts'

const signedInKey = 'signed-in'
export const recentsKey = 'recents'
export const shiftNoticePrefix = 'crewShift:'

export function currentLogin(): string | null {
  try {
    return localStorage.getItem(signedInKey)
  } catch {
    return null
  }
}

export function probablySignedIn(): boolean {
  return currentLogin() !== null
}

function forgetKept(): void {
  for (const name of [keptAnswers, keptPhotos]) {
    globalThis.caches?.delete(name).catch(() => undefined)
  }
}

export function rememberSignedIn(signedIn: boolean): void {
  if (!signedIn) {
    forgetKept()
  }
  try {
    if (!signedIn) {
      localStorage.removeItem(signedInKey)
      localStorage.removeItem(recentsKey)
      Object.keys(localStorage)
        .filter((key) => key.startsWith(shiftNoticePrefix))
        .forEach((key) => localStorage.removeItem(key))
    } else if (currentLogin() === null) {
      localStorage.setItem(signedInKey, String(Math.random()))
    }
  } catch {
    return
  }
}
