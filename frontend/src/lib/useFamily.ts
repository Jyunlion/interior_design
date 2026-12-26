import { useEffect, useRef, useState } from 'react'
import type { FamilyOpinion } from '../api/types.ts'
import { loadFamilyMember, saveFamilyMember } from './family.ts'
import { errorMessage } from '../api/request.ts'

type Save = () => Promise<{ family: FamilyOpinion[] }>
type Queued = { save: Save; place: string; over: object }

export type FamilyProblem = { place: string; message: string }

const nobody: FamilyOpinion[] = []

export function useFamily(token: string, content: object, family: FamilyOpinion[] = nobody, handled: (failure: unknown, key: string) => Promise<boolean>) {
  const [member, setMember] = useState(() => loadFamilyMember(token))
  const [local, setLocal] = useState<{ over: object; opinions: FamilyOpinion[] } | null>(null)
  const [problem, setProblem] = useState<FamilyProblem | null>(null)
  const queue = useRef(new Map<string, Queued>())
  const running = useRef<Promise<boolean> | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const opinions = local?.over === content ? local.opinions : family

  async function drain(): Promise<boolean> {
    for (let next = queue.current.entries().next(); !next.done; next = queue.current.entries().next()) {
      const [key, queued] = next.value
      queue.current.delete(key)
      try {
        const { family: saved } = await queued.save()
        if (queue.current.size === 0) {
          setLocal({ over: queued.over, opinions: saved })
        }
        setProblem(null)
      } catch (failure) {
        if (await handled(failure, key).catch(() => false)) {
          queue.current.clear()
          setProblem(null)
          return false
        }
        if (!queue.current.has(key)) {
          queue.current.set(key, queued)
        }
        setProblem({ place: queued.place, message: errorMessage(failure) })
        return false
      }
    }
    return true
  }

  function send(): Promise<boolean> {
    clearTimeout(timer.current)
    running.current ??= drain().finally(() => {
      running.current = null
    })
    return running.current
  }

  function say(next: FamilyOpinion[], key: string, place: string, save: Save, delayMs = 0): Promise<boolean> {
    setLocal({ over: content, opinions: next })
    queue.current.set(key, { save, place, over: content })
    if (delayMs === 0) {
      return send()
    }
    clearTimeout(timer.current)
    timer.current = setTimeout(() => void send(), delayMs)
    return Promise.resolve(true)
  }

  const flush = useRef(send)
  useEffect(() => {
    flush.current = send
  })
  useEffect(() => {
    const leaving = () => document.visibilityState === 'hidden' && void flush.current()
    document.addEventListener('visibilitychange', leaving)
    return () => {
      document.removeEventListener('visibilitychange', leaving)
      void flush.current()
    }
  }, [])

  return {
    member,
    opinions,
    problem,
    say,
    retry: () => void send(),
    settle: send,
    become: (name: string) => {
      saveFamilyMember(token, name)
      setMember(name)
    },
  }
}

export type Family = ReturnType<typeof useFamily>
