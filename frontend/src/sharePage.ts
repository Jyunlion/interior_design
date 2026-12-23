import { lazyPage } from './lib/lazyPage.ts'

export const SharePage = lazyPage(() => import('./pages/SharePage.tsx'))
export const AgreedDesignPage = lazyPage(() => import('./pages/AgreedDesignPage.tsx'))
export const ClosingPackPage = lazyPage(() => import('./pages/ClosingPackPage.tsx'))

export function isSharePath(pathname: string): boolean {
  return pathname.startsWith('/s/')
}
