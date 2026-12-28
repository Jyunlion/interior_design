import { type ComponentProps, Suspense, useContext, useState } from 'react'
import type { DimensionLine } from '../api/types.ts'
import { DimensionsContext } from '../lib/dimensionContext.ts'
import { altWithDimensions } from '../lib/dimensionText.ts'
import { DimensionOverlay } from './lazyOverlay.ts'

type Props = Omit<ComponentProps<'img'>, 'ref' | 'alt'> & { photoId?: number; lines?: DimensionLine[]; alt: string }

function DimensionedImage({ photoId = 0, lines: own, alt, ...image }: Props) {
  const known = useContext(DimensionsContext).linesOf(photoId)
  const lines = own ?? known
  const [element, setElement] = useState<HTMLImageElement | null>(null)
  return (
    <>
      <img {...image} ref={setElement} alt={altWithDimensions(alt, lines)} />
      {lines.length > 0 && element && (
        <Suspense fallback={null}>
          <DimensionOverlay image={element} lines={lines} />
        </Suspense>
      )}
    </>
  )
}

export default DimensionedImage
