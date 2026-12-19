import type { TodoTemplate, TodoTemplateInput } from '../api/types.ts'

export type TodoTemplateDraft = {
  name: string
  forClient: boolean
  text: string
}

export const maxTemplateItems = 20
const maxItemLength = 200

export function todoTemplateDrafts(templates: TodoTemplate[]): TodoTemplateDraft[] {
  return templates.map((template) => ({ name: template.name, forClient: template.forClient, text: template.items.join('\n') }))
}

function itemLines(text: string): string[] {
  return [
    ...new Set(
      text
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean),
    ),
  ]
}

export function parseTodoTemplates(drafts: TodoTemplateDraft[]): { templates: TodoTemplateInput[] } | { error: string } {
  const templates: TodoTemplateInput[] = []
  const seen = new Set<string>()
  for (const draft of drafts) {
    const name = draft.name.trim()
    const items = itemLines(draft.text)
    if (!name && items.length === 0) {
      continue
    }
    if (!name) {
      return { error: '待辦範本請填名稱' }
    }
    if (items.length === 0) {
      return { error: `「${name}」至少寫一項待辦` }
    }
    if (items.length > maxTemplateItems) {
      return { error: `「${name}」最多 ${maxTemplateItems} 項` }
    }
    if (items.some((item) => item.length > maxItemLength)) {
      return { error: `「${name}」每一項請在 ${maxItemLength} 字以內` }
    }
    if (seen.has(name)) {
      return { error: `待辦範本「${name}」重複了` }
    }
    seen.add(name)
    templates.push({ name, forClient: draft.forClient, items })
  }
  return { templates }
}

export function openTitles(todos: { title: string; doneAt: string | null }[]): Set<string> {
  return new Set(todos.filter((todo) => !todo.doneAt).map((todo) => todo.title.trim()))
}

export function bulkResultMessage(added: number, skipped: number): string {
  const parts = [added > 0 ? `已加入 ${added} 項` : '沒有新增待辦']
  if (skipped > 0) {
    parts.push(`${skipped} 項已有相同的未完成待辦，已略過`)
  }
  return parts.join('，')
}
