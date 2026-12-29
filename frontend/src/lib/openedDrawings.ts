import { useState } from 'react'
import { load, store } from './deviceStore.ts'

const keyPrefix = 'shareOpenedDrawing:'

function readOpened(versionId: number): boolean {
  return load(`${keyPrefix}${versionId}`, () => true) !== null
}

export function useOpenedDrawing(versionId: number): [boolean, () => void] {
  const [opened, setOpened] = useState(() => readOpened(versionId))

  function markOpened() {
    store(`${keyPrefix}${versionId}`, { opened: true })
    setOpened(true)
  }

  return [opened, markOpened]
}
