import { use, useLayoutEffect } from 'react'
import { arrivedPages, laterPagesArrival } from '../laterPages.ts'

function PagesArriving({ onArrived }: { onArrived: () => void }) {
  if (!arrivedPages()) {
    use(laterPagesArrival())
  }
  useLayoutEffect(onArrived, [onArrived])
  return null
}

export default PagesArriving
