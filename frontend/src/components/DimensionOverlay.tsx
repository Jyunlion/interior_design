import { useEffect, useState } from 'react'
import type { DimensionLine } from '../api/types.ts'
import { type Box, imageBox, type Size } from '../lib/dimensionLines.ts'
import DimensionLines from './DimensionLines.tsx'

type Place = { spot: { left: number; top: number }; frame: Size; box: Box }

function placeOf(image: HTMLImageElement): Place | null {
  const { offsetWidth: width, offsetHeight: height, naturalWidth, naturalHeight } = image
  if (width === 0 || height === 0 || naturalWidth === 0 || naturalHeight === 0) {
    return null
  }
  const { objectFit, objectPosition } = window.getComputedStyle(image)
  return { spot: { left: image.offsetLeft, top: image.offsetTop }, frame: { width, height }, box: imageBox({ width, height }, { width: naturalWidth, height: naturalHeight }, objectFit, objectPosition) }
}

function DimensionOverlay({ image, lines }: { image: HTMLImageElement; lines: DimensionLine[] }) {
  const [place, setPlace] = useState<Place | null>(() => placeOf(image))

  useEffect(() => {
    const measure = () => setPlace(placeOf(image))
    image.addEventListener('load', measure)
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null
    observer?.observe(image)
    return () => {
      image.removeEventListener('load', measure)
      observer?.disconnect()
    }
  }, [image])

  return (
    place && (
      <span className="dimension-overlay" style={{ ...place.spot, ...place.frame }}>
        <DimensionLines lines={lines} box={place.box} frame={place.frame} />
      </span>
    )
  )
}

export default DimensionOverlay
