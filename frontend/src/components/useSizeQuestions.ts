import { useEffect, useRef, useState } from 'react'
import type { SizeReading } from '../lib/sizeCheck.ts'

const settleAfterTapMs = 250

export type SizeQuestion<K extends string> = { key: K; label: string; typed: string; reading: Omit<SizeReading, 'cm'> }

export function useSizeQuestions<K extends string>(fields: SizeQuestion<K>[], saved: Partial<Record<K, string>>) {
  const [left, setLeft] = useState<K[]>([])
  const [accepted, setAccepted] = useState(saved)
  const inputs = useRef<Partial<Record<K, HTMLInputElement | null>>>({})
  const settling = useRef<number[]>([])

  useEffect(() => {
    const timers = settling.current
    return () => timers.forEach((timer) => window.clearTimeout(timer))
  }, [])

  const open = fields.filter(({ key, typed, reading }) => reading.doubt && (reading.unusable || accepted[key] !== typed))

  return {
    doubtOf: (key: K) => open.find((field) => field.key === key)?.reading.doubt ?? '',
    questions: open.filter(({ key }) => left.includes(key)),
    leave: (key: K) => {
      settling.current.push(window.setTimeout(() => setLeft((keys) => (keys.includes(key) ? keys : [...keys, key])), settleAfterTapMs))
    },
    accept: (key: K) => setAccepted((current) => ({ ...current, [key]: fields.find((field) => field.key === key)?.typed })),
    fieldRef: (key: K) => (input: HTMLInputElement | null) => {
      inputs.current[key] = input
    },
    settled: () => {
      if (open.length === 0) {
        return true
      }
      setLeft(fields.map(({ key }) => key))
      inputs.current[open[0].key]?.focus()
      return false
    },
  }
}
