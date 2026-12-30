import { request } from './request.ts'
import type { ShareView } from './types.ts'

let started = 0
let shown = 0

export async function inOrder(token: string, send: () => Promise<ShareView>): Promise<ShareView> {
  const turn = ++started
  const view = await send()
  if (turn < shown) {
    return request<ShareView>('GET', `/share/${encodeURIComponent(token)}`)
  }
  shown = turn
  return view
}
