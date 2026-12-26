import { useEffect, useRef, useState } from 'react'
import { shrinkPhoto } from './photoResize.ts'
import { type Shot, shotKeeper, takeShot } from './spotShots.ts'
import { errorMessage } from '../api/request.ts'

type Keeper = { for: string; keep: () => Promise<void> }

export function useShot(target: { id: number; name: string }) {
  const [shot, setShot] = useState<Shot | null>(null)
  const [keeper, setKeeper] = useState<Keeper | null>(null)
  const [busy, setBusy] = useState(false)
  const [kept, setKept] = useState(false)
  const [error, setError] = useState('')
  const [url, setUrl] = useState('')
  const shownUrl = useRef('')

  useEffect(
    () => () => {
      URL.revokeObjectURL(shownUrl.current)
    },
    [],
  )

  function show(file: File | null) {
    URL.revokeObjectURL(shownUrl.current)
    shownUrl.current = file ? URL.createObjectURL(file) : ''
    setUrl(shownUrl.current)
  }

  async function take(file: File) {
    setError('')
    const taken = takeShot(await shrinkPhoto(file))
    show(taken.file)
    setShot(taken)
  }

  function discard() {
    show(null)
    setShot(null)
    setKeeper(null)
    setKept(false)
    setError('')
  }

  async function keep(spot: { id: number; name: string }): Promise<boolean> {
    if (!shot) {
      return false
    }
    const wanted = `${spot.id} ${spot.name}`
    const current = keeper?.for === wanted ? keeper : { for: wanted, keep: shotKeeper(target, spot, shot) }
    setKeeper(current)
    setBusy(true)
    setError('')
    try {
      await current.keep()
      setKept(true)
      return true
    } catch (failure) {
      setError(`還沒存進去：${errorMessage(failure)}`)
      return false
    } finally {
      setBusy(false)
    }
  }

  return { shot, url, busy: busy || kept, error, take, discard, keep }
}
