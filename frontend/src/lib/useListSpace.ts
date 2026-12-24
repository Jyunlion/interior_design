import { useState } from 'react'
import { spaceInText } from './spaceInText.ts'

export const spaceMissing = '請選空間'

export function useListSpace(text: string, spaces: string[]) {
  const [picked, setPicked] = useState<string | null>(null)
  const [last, setLast] = useState<string | null>(null)
  const space = picked ?? spaceInText(text, spaces) ?? last

  return {
    space,
    pick: (chosen: string) => setPicked(chosen),
    keep: () => {
      setLast(space)
      setPicked(null)
    },
  }
}
