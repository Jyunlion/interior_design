import type { DesignBoard } from './types.ts'
import { request } from './request.ts'

export const designBoardApi = {
  load: () => request<DesignBoard>('GET', '/design-board'),
}
