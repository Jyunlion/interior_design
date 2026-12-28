import { materialOrdersAskedInput } from './pageInputs.ts'
import { request } from './request.ts'
import type { MaterialOrder, MaterialOrderAsk, SiteMaterials } from './types.ts'

export const siteMaterialsApi = {
  list: () => request<SiteMaterials>('GET', '/site-materials'),
  setAsked: (orders: MaterialOrderAsk[]) => request<{ orders: MaterialOrder[] }>('PUT', '/material-orders/asked', materialOrdersAskedInput({ orders })),
}
