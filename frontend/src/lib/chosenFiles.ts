import type { ChangeEvent } from 'react'

export function chosenBy(onFiles: (files: File[]) => void) {
  return ({ target }: ChangeEvent<HTMLInputElement>) => {
    const files = [...(target.files ?? [])]
    target.value = ''
    if (files.length > 0) {
      onFiles(files)
    }
  }
}
