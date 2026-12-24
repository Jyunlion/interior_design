import { useEffect, useState } from 'react'
import { defaultRatio, frameRatio } from './photoSpots.ts'

export function usePhotoRatio(url: string | undefined): number {
  const [measured, setMeasured] = useState<{ url: string; ratio: number } | null>(null)

  useEffect(() => {
    if (!url) {
      return
    }
    const image = new Image()
    image.onload = () => setMeasured({ url, ratio: frameRatio(image.naturalWidth, image.naturalHeight) })
    image.src = url
    return () => {
      image.onload = null
    }
  }, [url])

  return measured && measured.url === url ? measured.ratio : defaultRatio
}
