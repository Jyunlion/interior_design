import { use, useLayoutEffect } from 'react'
import { laterPagesArrival } from '../laterPages.ts'

function PagesArriving({ onArrived }: { onArrived: () => void }) {
  use(laterPagesArrival())
  useLayoutEffect(onArrived, [onArrived])
  return null
}

export default PagesArriving
