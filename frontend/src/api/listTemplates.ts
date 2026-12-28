import type { CareGuideInput, TodoTemplate, TodoTemplateInput, CareGuideTemplate, PhotoListTemplate, WorkStandardListInput, WorkStandardTemplate, PhotoListInput } from './types.ts'
import { request } from './request.ts'
import { careGuideInput, todoTemplateInput, todoTemplateItemInput, workStandardListInput, photoListInput } from './pageInputs.ts'

export const listTemplatesApi = {
  listCareGuides: () => request<CareGuideTemplate[]>('GET', '/care-guides'),
  replaceCareGuides: (guides: CareGuideInput[]) => request<CareGuideTemplate[]>('PUT', '/care-guides', { guides: guides.map(careGuideInput) }),
  resetCareGuides: () => request<CareGuideTemplate[]>('DELETE', '/care-guides'),
  replaceWorkStandards: (lists: WorkStandardListInput[]) => request<WorkStandardTemplate[]>('PUT', '/work-standards', { lists: lists.map(workStandardListInput) }),
  resetWorkStandards: () => request<WorkStandardTemplate[]>('DELETE', '/work-standards'),
  listTakeOverChecks: () => request<WorkStandardTemplate[]>('GET', '/take-over-checks'),
  replaceTakeOverChecks: (lists: WorkStandardListInput[]) => request<WorkStandardTemplate[]>('PUT', '/take-over-checks', { lists: lists.map(workStandardListInput) }),
  listLeaveChecks: () => request<WorkStandardTemplate[]>('GET', '/leave-checks'),
  replaceLeaveChecks: (lists: WorkStandardListInput[]) => request<WorkStandardTemplate[]>('PUT', '/leave-checks', { lists: lists.map(workStandardListInput) }),
  resetLeaveChecks: () => request<WorkStandardTemplate[]>('DELETE', '/leave-checks'),
  resetTakeOverChecks: () => request<WorkStandardTemplate[]>('DELETE', '/take-over-checks'),
  replacePhotoLists: (lists: PhotoListInput[]) => request<PhotoListTemplate[]>('PUT', '/photo-lists', { lists: lists.map(photoListInput) }),
  resetPhotoLists: () => request<PhotoListTemplate[]>('DELETE', '/photo-lists'),
  replaceTodoTemplates: (templates: TodoTemplateInput[]) => request<TodoTemplate[]>('PUT', '/todo-templates', { templates: templates.map((template) => todoTemplateInput({ ...template, items: template.items.map(todoTemplateItemInput) })) }),
  resetTodoTemplates: () => request<TodoTemplate[]>('DELETE', '/todo-templates'),
}
