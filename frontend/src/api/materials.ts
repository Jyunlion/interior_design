import { request } from './client.ts'
import { selectionTradeInput } from './inputs.ts'
import { materialInput } from './pageInputs.ts'
import type { Material, MaterialInput, ProposalItemInput, SavedMaterial, SelectionInput, SelectionTradeInput } from './types.ts'

export const materialsApi = {
  list: () => request<Material[]>('GET', '/materials'),
  get: (id: number) => request<Material>('GET', `/materials/${id}`),
  create: (input: MaterialInput) => request<Material>('POST', '/materials', materialInput(input)),
  update: (id: number, input: MaterialInput) => request<Material>('PUT', `/materials/${id}`, materialInput(input)),
  delete: (id: number) => request<void>('DELETE', `/materials/${id}`),
  toSelection: (caseId: number, materialId: number) => request<SelectionInput>('POST', `/cases/${caseId}/selection-from-material/${materialId}`),
  toProposalItem: (caseId: number, materialId: number) => request<ProposalItemInput>('POST', `/cases/${caseId}/proposal-item-from-material/${materialId}`),
  saveProposalItem: (itemId: number, input: SelectionTradeInput) => request<SavedMaterial>('POST', `/proposal-items/${itemId}/material`, selectionTradeInput(input)),
  saveSelection: (selectionId: number) => request<SavedMaterial>('POST', `/selections/${selectionId}/material`),
  uploadPhoto: (file: File) => {
    const form = new FormData()
    form.append('photo', file)
    return request<{ id: number }>('POST', '/material-photos', form)
  },
}

export function materialPhotoUrl(id: number): string {
  return `/api/material-photos/${id}`
}
