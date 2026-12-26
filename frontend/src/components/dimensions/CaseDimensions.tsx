import { Suspense, useCallback, useState } from 'react'
import { Outlet, useLocation } from 'react-router'
import { type CaseDimensions as OfCase, CaseDimensionsContext, noCaseDimensions } from '../../lib/caseDimensions.ts'
import { type Dimensions, DimensionsContext, noDimensions } from '../../lib/dimensionContext.ts'
import { useFreshPage } from '../../lib/freshPage.ts'
import { lazyExtra } from '../../lib/lazyExtra.ts'

const LoadDimensions = lazyExtra(() => import('./LoadDimensions.tsx'))

export type FoundDimensions = { caseId: number; ofCase: OfCase; lines: Dimensions }

function CaseDimensions() {
  const caseId = Number(/^\/cases\/(\d+)/.exec(useLocation().pathname)?.[1] ?? 0)
  const page = useFreshPage()
  const [found, setFound] = useState<FoundDimensions | null>(null)
  const onFound = useCallback((next: FoundDimensions) => setFound(next), [])
  const current = found?.caseId === caseId ? found : null
  return (
    <CaseDimensionsContext.Provider value={current?.ofCase ?? noCaseDimensions}>
      <DimensionsContext.Provider value={current?.lines ?? noDimensions}>
        <Outlet key={page} />
      </DimensionsContext.Provider>
      {caseId > 0 && (
        <Suspense fallback={null}>
          <LoadDimensions key={caseId} caseId={caseId} onFound={onFound} />
        </Suspense>
      )}
    </CaseDimensionsContext.Provider>
  )
}

export default CaseDimensions
