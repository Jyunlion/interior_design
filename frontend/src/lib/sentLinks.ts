import { useSyncExternalStore } from 'react'
import { ApiError, request } from '../api/request.ts'

type Marks = ReadonlyMap<string, string | null>

let marks: Marks = new Map()
let recordedCount = 0
const underway = new Map<string, Promise<void>>()
const watchers = new Set<() => void>()

function tell() {
  watchers.forEach((watcher) => watcher())
}

function watch(watcher: () => void): () => void {
  watchers.add(watcher)
  return () => watchers.delete(watcher)
}

function mark(token: string, sentAt: string | null) {
  marks = new Map(marks).set(token, sentAt)
  tell()
}

function sentPath(token: string): string {
  return `/share-links/${encodeURIComponent(token)}/sent`
}

export function recordLinkSent(token: string): Promise<void> {
  const earlier = underway.get(token)
  if (earlier) {
    return earlier
  }
  const recording = request<void>('POST', sentPath(token)).finally(() => {
    underway.delete(token)
    recordedCount += 1
    tell()
  })
  underway.set(token, recording)
  mark(token, new Date().toISOString())
  return recording
}

export function markLinkSent(token: string): void {
  void recordLinkSent(token).catch(() => undefined)
}

export async function takeBackLinkSent(token: string): Promise<void> {
  try {
    await request<void>('DELETE', sentPath(token))
    mark(token, null)
  } catch (failure) {
    if (!(failure instanceof ApiError) || failure.status !== 409) {
      throw failure
    }
    marks = new Map([...marks].filter(([other]) => other !== token))
    recordedCount += 1
    tell()
  }
}

export function useSentMarks(): Marks {
  return useSyncExternalStore(watch, () => marks)
}

export function useRecordedSends(): number {
  return useSyncExternalStore(watch, () => recordedCount)
}
