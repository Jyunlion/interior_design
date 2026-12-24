import { lazyPage } from '../lib/lazyPage.ts'

const load = () => import('./whenSignedIn.ts')

export const KeptNotice = lazyPage<{ since: string }>(load)
export const NeedsNetworkPage = lazyPage(() => load().then((page) => ({ default: page.NeedsNetworkPage })))
export const setUpOffline = () => load().then((page) => page.setUpOffline()).catch(() => undefined)
