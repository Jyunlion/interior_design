import type { PhoneAgreementPlace } from '../api/types.ts'

export type CallAbout = `visit:${number}` | `contact:${number}`
export type ComingBack = 'seen' | 'focused'

const key = 'phoneCall'
const tooShortMs = 5000
const forgottenAfterMs = 3_600_000
const kept = /^(visit|contact):(\d+)@(\d+)$/

let inMemory = ''

export function rememberCall(about: CallAbout, now = Date.now()): void {
  inMemory = `${about}@${now}`
  try {
    sessionStorage.setItem(key, inMemory)
  } catch {
    return
  }
}

export function forgetCall(): void {
  inMemory = ''
  try {
    sessionStorage.removeItem(key)
  } catch {
    return
  }
}

function lastCall(): string {
  try {
    return sessionStorage.getItem(key) ?? inMemory
  } catch {
    return inMemory
  }
}

export function callToAskAbout(back: ComingBack, now = Date.now()): PhoneAgreementPlace | null {
  const [, kind, id, at] = kept.exec(lastCall()) ?? []
  if (!kind) {
    return null
  }
  const passed = now - Number(at)
  if (passed < tooShortMs && back === 'focused') {
    return null
  }
  if (passed < tooShortMs || passed > forgottenAfterMs) {
    forgetCall()
    return null
  }
  return kind === 'visit' ? { visitId: Number(id), contactId: 0 } : { visitId: 0, contactId: Number(id) }
}
