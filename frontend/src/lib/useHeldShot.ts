import { useCallback, useEffect, useRef, useState } from 'react'
import { type KeptRecord, keepRecord } from './keptRecord.ts'
import { shrinkPhoto } from './photoResize.ts'
import type { QuickKind } from './quickDrafts.ts'

type Value = Record<string, unknown>

export type HeldShot = { url: string; onlyHere: boolean; change: (value: Value) => void; addPhoto: (file: File) => Promise<boolean>; finish: () => Promise<void> }

type Held = { url: string; record: Promise<KeptRecord> }

export function useHeldShot(kind: QuickKind, target: { id: number; name: string }) {
  const [held, setHeld] = useState<Held | null>(null)
  const [onlyHere, setOnlyHere] = useState(false)
  const latest = useRef<Held | null>(null)

  const show = useCallback((next: Held | null) => {
    if (latest.current) {
      URL.revokeObjectURL(latest.current.url)
    }
    latest.current = next
    setHeld(next)
    setOnlyHere(false)
  }, [])

  useEffect(
    () => () => {
      const left = latest.current
      if (left) {
        URL.revokeObjectURL(left.url)
        void left.record.then((record) => (record.onPhone ? record.finish() : undefined))
      }
    },
    [],
  )

  async function take(file: File, value: Value, more: File[] = []) {
    const [photo, ...others] = await Promise.all([file, ...more].map((each) => shrinkPhoto(each)))
    const record = keepRecord(kind, target, value, [photo, ...others])
    const taken = { url: URL.createObjectURL(photo), record }
    show(taken)
    const { onPhone } = await record
    if (latest.current === taken) {
      setOnlyHere(!onPhone)
    }
  }

  const shot: HeldShot | null = held && {
    url: held.url,
    onlyHere,
    change: (value) => void held.record.then((record) => record.change(value)),
    addPhoto: async (file) => {
      const photo = await shrinkPhoto(file)
      return (await held.record).addPhoto(photo)
    },
    finish: async () => (await held.record).finish(),
  }

  return {
    shot,
    take,
    done: () => show(null),
    drop: () => {
      void held?.record.then((record) => record.drop())
      show(null)
    },
  }
}
