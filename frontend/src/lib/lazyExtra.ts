import { type ComponentType, lazy } from 'react'

export function lazyExtra<P>(importer: () => Promise<{ default: ComponentType<P> }>, instead: ComponentType<P> = () => null) {
  return Object.assign(
    lazy(() => importer().catch(() => ({ default: instead }))),
    { preload: () => importer().then(() => undefined, () => undefined) },
  )
}
