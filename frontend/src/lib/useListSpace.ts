import { useState } from 'react'
import { spaceInText } from './spaceInText.ts'

export const spaceMissing = '請選空間'

export function useListSpace(text: string, spaces: string[], first: string | null = null) {
  const [picked, setPicked] = useState(first)
  const [last, setLast] = useState<string | null>(null)
  const space = picked ?? spaceInText(text, spaces) ?? last

  return {
    space,
    pick: (chosen: string) => setPicked(chosen),
    keep: () => {
      setLast(space)
      setPicked((current) => (current === picked ? first : current))
    },
  }
}
