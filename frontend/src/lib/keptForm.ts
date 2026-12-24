export type KeptPhotos = {
  upload: (file: File) => Promise<{ id: number }>
  persistKey: string
  initialFiles: File[]
  markup: boolean
  saveFirst: boolean
}

export type KeptForm<T> = {
  initial: T | null
  keep: (value: T, photosWaiting?: number) => void
  photos: KeptPhotos
  waiting: number
}
