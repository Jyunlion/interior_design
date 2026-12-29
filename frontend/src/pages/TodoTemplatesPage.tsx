import type { TodoTemplate, TodoTemplateInput } from '../api/types.ts'
import { casePageApi } from '../api/casePage.ts'
import { listTemplatesApi } from '../api/listTemplates.ts'
import ErrorText from '../components/ErrorText.tsx'
import PageHeader from '../components/PageHeader.tsx'
import RowEditor from '../components/RowEditor.tsx'
import SeenBy from '../components/SeenBy.tsx'
import RestoreExamples from '../components/templates/RestoreExamples.tsx'
import TodoTemplateEditor from '../components/templates/TodoTemplateEditor.tsx'
import { blankTodoTemplate, maxTemplates, todoTemplateDraft } from '../lib/todoTemplates.ts'
import { useTemplateRows } from '../lib/useTemplateRows.ts'
import { type ListSource, useTemplateList } from '../lib/useTradeTemplates.ts'
import '../styles/sheets.css'
import '../styles/trade-templates.css'

const title = '待辦範本'

const source: ListSource<TodoTemplateInput, TodoTemplate> = {
  load: casePageApi.listTodoTemplates,
  replace: listTemplatesApi.replaceTodoTemplates,
  reset: listTemplatesApi.resetTodoTemplates,
  asInput: ({ name, forClient, items }) => ({ name, forClient, items }),
}

function TodoTemplatesPage() {
  const { templates, error, newKey, put, remove, restoreExamples } = useTemplateList(source)
  const { rows, list, saved, newRow, startAdding, toggle, finish, removeRow } = useTemplateRows({ templates, newKey, remove })

  if (templates === null) {
    return (
      <main className="page">
        <PageHeader title={title} backTo="/studio" />
        {error ? <ErrorText message={error} /> : <p className="muted">載入中…</p>}
      </main>
    )
  }

  const editor = (key: number, template: TodoTemplateInput | null) => (
    <RowEditor rows={rows} row={key}>
      <TodoTemplateEditor
        start={template ? todoTemplateDraft(template) : blankTodoTemplate}
        adding={template === null}
        otherNames={templates.filter((other) => other.key !== key).map(({ name }) => name)}
        onSave={(next) => put(key, next)}
        onSaved={() => finish(key)}
        onRemove={() => removeRow(key)}
        onClose={() => rows.close(key)}
      />
    </RowEditor>
  )

  return (
    <main className="page">
      <PageHeader title={title} backTo="/studio" />
      {templates.length === 0 && newRow === null && <p className="muted">目前沒有任何範本。</p>}
      <ul ref={list} className="group" aria-label={title} hidden={templates.length === 0 && newRow === null}>
        {[...templates, ...(newRow === null ? [] : [{ key: newRow }])].map((row) => (
          <li key={row.key} data-template={row.key} className="sheet-item">
            {'name' in row ? (
              <button type="button" className="sheet-row__main" aria-expanded={rows.isOpen(row.key)} onClick={() => toggle(row.key)}>
                <span className="sheet-row__line">
                  <span className="sheet-row__what">
                    <span className="sheet-row__title">{row.name}</span>
                    {row.forClient && <SeenBy who="client" />}
                  </span>{' '}
                  <span className="sheet-row__numbers muted">{row.items.length} 項</span>
                </span>
                {!rows.isOpen(row.key) && <span className="sheet-row__note sheet-row__note--one-line">{row.items.map((item) => item.title).join('、')}</span>}
              </button>
            ) : (
              <h2 className="template-new">新範本</h2>
            )}
            {saved === row.key && (
              <p className="template-saved" role="status">
                ✓ 已儲存，之後套用會用新的內容。
              </p>
            )}
            {editor(row.key, 'name' in row ? row : null)}
          </li>
        ))}
      </ul>
      {newRow === null &&
        (templates.length < maxTemplates ? (
          <button type="button" className="button button--quiet template-add" onClick={startAdding}>
            ＋ 新增範本
          </button>
        ) : (
          <p className="hint">最多 {maxTemplates} 份範本。</p>
        ))}
      {!rows.anyOpen && <RestoreExamples onRestore={restoreExamples} lost="全部範本都會換回內建的範例" />}
    </main>
  )
}

export default TodoTemplatesPage
