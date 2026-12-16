import { lazyPage } from './lib/lazyPage.ts'

export const SharePage = lazyPage(() => import('./pages/SharePage.tsx'))

export function isSharePath(pathname: string): boolean {
  return pathname.startsWith('/s/')
}
