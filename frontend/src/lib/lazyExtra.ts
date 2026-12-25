import { type ComponentType, lazy } from 'react'

export function lazyExtra<P>(importer: () => Promise<{ default: ComponentType<P> }>) {
  const nothing: ComponentType<P> = () => null
  return Object.assign(
    lazy(() => importer().catch(() => ({ default: nothing }))),
    { preload: () => importer().then(() => undefined, () => undefined) },
  )
}
