import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { loadPicture, type Picture } from './boardDrawing.ts'

export type Pictures = { ready: ReadonlyMap<string, Picture>; failed: string[]; waiting: number; retry: () => void }

type Outcome = Picture | 'failed'

export function usePictures(urls: string[]): Pictures {
  const [outcomes, setOutcomes] = useState<ReadonlyMap<string, Outcome>>(new Map())
  const asked = useRef(new Set<string>())
  const wanted = urls.join('\n')

  useEffect(() => {
    for (const url of wanted.split('\n').filter((one) => one && !asked.current.has(one))) {
      asked.current.add(url)
      const settle = (outcome: Outcome) => setOutcomes((current) => new Map(current).set(url, outcome))
      loadPicture(url).then(settle, () => settle('failed'))
    }
  }, [wanted, outcomes])

  const failed = urls.filter((url) => outcomes.get(url) === 'failed')

  const retry = useCallback(() => {
    setOutcomes((current) => {
      const kept = new Map([...current].filter(([, outcome]) => outcome !== 'failed'))
      asked.current = new Set(kept.keys())
      return kept
    })
  }, [])

  const ready = useMemo(() => new Map([...outcomes].flatMap(([url, outcome]) => (outcome === 'failed' ? [] : [[url, outcome] as const]))), [outcomes])
  return { ready, failed, waiting: urls.filter((url) => !outcomes.has(url)).length, retry }
}
