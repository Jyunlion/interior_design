import { useEffect, useState } from 'react'
import { api } from '../api/client.ts'

export const defaultTargetMarginPercent = 20

let remembered: number | null = null

export function rememberTargetMargin(percent: unknown) {
  if (typeof percent === 'number' && Number.isInteger(percent)) {
    remembered = percent
  }
}

export function forgetTargetMargin() {
  remembered = null
}

export function useTargetMargin(): number {
  const [target, setTarget] = useState(remembered ?? defaultTargetMarginPercent)
  useEffect(() => {
    if (remembered !== null) {
      return
    }
    let active = true
    api
      .getStudio()
      .then((studio) => {
        rememberTargetMargin(studio.targetMarginPercent)
        if (active && remembered !== null) {
          setTarget(remembered)
        }
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [])
  return target
}
