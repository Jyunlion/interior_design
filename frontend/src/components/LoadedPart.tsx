import type { ComponentType } from 'react'

type Props<P> = { part: ComponentType<P>; with: P }

function LoadedPart<P extends object>({ part: Part, with: props }: Props<P>) {
  return <Part {...props} />
}

export default LoadedPart
