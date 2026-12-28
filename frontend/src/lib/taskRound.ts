import { useSyncExternalStore } from 'react'
import type { Case } from '../api/types.ts'
import type { HomeTask } from './homeTasks.ts'

export type RoundList = { tasks: HomeTask[]; cases: Case[] }

export type TaskRound = RoundList & { openedKey: string }

let round: TaskRound | null = null
const watchers = new Set<() => void>()

function change(next: TaskRound | null): void {
  if (round !== next) {
    round = next
    watchers.forEach((watcher) => watcher())
  }
}

function watch(watcher: () => void): () => void {
  watchers.add(watcher)
  return () => watchers.delete(watcher)
}

export const beginRound = (next: TaskRound) => change(next)

export const endRound = () => change(null)

export function useTaskRound(): TaskRound | null {
  return useSyncExternalStore(watch, () => round)
}
