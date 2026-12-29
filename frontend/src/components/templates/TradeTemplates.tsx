import type { TradeTemplateRules } from '../../lib/tradeTemplates.ts'
import { useTemplateRows } from '../../lib/useTemplateRows.ts'
import { type StoredTemplate, type TemplateSource, useTradeTemplates } from '../../lib/useTradeTemplates.ts'
import ErrorText from '../ErrorText.tsx'
import PageHeader from '../PageHeader.tsx'
import RowEditor from '../RowEditor.tsx'
import SeenBy, { type Viewer } from '../SeenBy.tsx'
import RestoreExamples from './RestoreExamples.tsx'
import TemplateEditor from './TemplateEditor.tsx'
import '../../styles/sheets.css'
import '../../styles/trade-templates.css'

type Props = {
  title: string
  seenBy: Viewer
  when: string
  emptyText: string
  savedText: string
  deletedEffect: (trade: string) => string
  rules: TradeTemplateRules
  source: TemplateSource
}

function TradeTemplates({ title, seenBy, when, emptyText, savedText, deletedEffect, rules, source }: Props) {
  const { templates, error, newKey, put, remove, restoreExamples } = useTradeTemplates(source)
  const { rows, list, saved, newRow, startAdding, toggle, finish, removeRow } = useTemplateRows({ templates, newKey, remove })

  if (templates === null) {
    return (
      <main className="page">
        <PageHeader title={title} backTo="/studio" />
        {error ? <ErrorText message={error} /> : <p className="muted">載入中…</p>}
      </main>
    )
  }

  const shown: StoredTemplate[] = newRow === null ? templates : [...templates, { key: newRow, trade: '', lines: [], example: false }]
  const untouched = templates.length > 0 && templates.every(({ example }) => example)

  return (
    <main className="page">
      <PageHeader title={title} backTo="/studio" />
      <div className="template-when">
        <SeenBy who={seenBy} />
        <span>{when}</span>
      </div>
      {untouched && <p className="template-untouched">都是內建範例，點開改成你的做法</p>}
      {shown.length === 0 && <p className="muted">{emptyText}</p>}
      <ul ref={list} className="group" aria-label={title} hidden={shown.length === 0}>
        {shown.map(({ key, trade, lines, example }) => (
          <li key={key} data-template={key} className="sheet-item">
            {trade ? (
              <button type="button" className="sheet-row__main" aria-expanded={rows.isOpen(key)} onClick={() => toggle(key)}>
                <span className="sheet-row__line">
                  <span className="sheet-row__what">
                    <span className="sheet-row__title">{trade}</span> {example && !untouched && <span className="badge template-example">範例</span>}
                  </span>{' '}
                  <span className="sheet-row__numbers muted">
                    {lines.length} {rules.unit}
                  </span>
                </span>
                {!rows.isOpen(key) && <span className="sheet-row__note sheet-row__note--one-line">{lines[0]}</span>}
              </button>
            ) : (
              <h2 className="template-new">新工種</h2>
            )}
            {saved === key && (
              <p className="template-saved" role="status">
                ✓ {savedText}
              </p>
            )}
            <RowEditor rows={rows} row={key}>
              <TemplateEditor
                start={{ trade, lines }}
                adding={!trade}
                otherTrades={templates.filter((other) => other.key !== key).map((other) => other.trade)}
                rules={rules}
                deletedEffect={deletedEffect}
                newKey={newKey}
                onSave={(next) => put(key, next)}
                onSaved={() => finish(key)}
                onRemove={() => removeRow(key)}
                onClose={() => rows.close(key)}
              />
            </RowEditor>
          </li>
        ))}
      </ul>
      {newRow === null &&
        (templates.length < rules.maxTrades ? (
          <button type="button" className="button button--quiet template-add" onClick={startAdding}>
            ＋ 新增工種
          </button>
        ) : (
          <p className="hint">最多 {rules.maxTrades} 個工種。</p>
        ))}
      {!rows.anyOpen && <RestoreExamples onRestore={restoreExamples} lost="每個工種都會換回內建的範例" />}
    </main>
  )
}

export default TradeTemplates
