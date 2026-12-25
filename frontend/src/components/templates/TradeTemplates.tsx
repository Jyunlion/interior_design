import { useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { focusRegion } from '../../lib/focus.ts'
import { revealField, revealPanel } from '../../lib/reveal.ts'
import type { TradeTemplateRules } from '../../lib/tradeTemplates.ts'
import { useRowEditors } from '../../lib/useRowEditors.ts'
import { type StoredTemplate, type TemplateSource, useTradeTemplates } from '../../lib/useTradeTemplates.ts'
import ErrorText from '../ErrorText.tsx'
import PageHeader from '../PageHeader.tsx'
import RowEditor from '../RowEditor.tsx'
import RestoreExamples from './RestoreExamples.tsx'
import TemplateEditor from './TemplateEditor.tsx'
import '../../styles/sheets.css'
import '../../styles/trade-templates.css'

type Props = {
  title: string
  hint: string
  emptyText: string
  savedText: string
  deletedEffect: (trade: string) => string
  rules: TradeTemplateRules
  source: TemplateSource
}

function TradeTemplates({ title, hint, emptyText, savedText, deletedEffect, rules, source }: Props) {
  const { templates, error, newKey, put, remove, restoreExamples } = useTradeTemplates(source)
  const rows = useRowEditors()
  const [adding, setAdding] = useState<number | null>(null)
  const [saved, setSaved] = useState<number | null>(null)
  const list = useRef<HTMLUListElement>(null)

  if (templates === null) {
    return (
      <main className="page">
        <PageHeader title={title} backTo="/studio" />
        {error ? <ErrorText message={error} /> : <p className="muted">載入中…</p>}
      </main>
    )
  }

  const showsNew = adding !== null && rows.isOpen(adding) && !templates.some(({ key }) => key === adding)
  const shown: StoredTemplate[] = showsNew ? [...templates, { key: adding, trade: '', lines: [], example: false }] : templates

  function startAdding() {
    const key = newKey()
    setSaved(null)
    setAdding(key)
    rows.open(key)
    revealField(list.current?.querySelector<HTMLElement>(`[data-template="${key}"] input`))
  }

  function toggle(key: number) {
    setSaved(null)
    rows.toggle(key)
  }

  function finish(key: number) {
    flushSync(() => {
      rows.close(key)
      setSaved(key)
    })
    const row = list.current?.querySelector<HTMLElement>(`[data-template="${key}"]`)
    revealPanel(row)
    row?.querySelector('button')?.focus({ preventScroll: true })
  }

  async function removeTrade(key: number) {
    await remove(key)
    rows.close(key)
    focusRegion(list.current)
  }

  return (
    <main className="page">
      <PageHeader title={title} backTo="/studio" />
      <p className="hint">{hint}</p>
      {templates.some(({ example }) => example) && (
        <p className="hint">
          <span className="badge template-example">範例</span> 是內建的內容，請換成你自己的做法。
        </p>
      )}
      {shown.length === 0 && <p className="muted">{emptyText}</p>}
      <ul ref={list} className="group" aria-label={title} hidden={shown.length === 0}>
        {shown.map(({ key, trade, lines, example }) => (
          <li key={key} data-template={key} className="sheet-item">
            {trade ? (
              <button type="button" className="sheet-row__main" aria-expanded={rows.isOpen(key)} onClick={() => toggle(key)}>
                <span className="sheet-row__line">
                  <span className="sheet-row__what">
                    <span className="sheet-row__title">{trade}</span> {example && <span className="badge template-example">範例</span>}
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
                onRemove={() => removeTrade(key)}
                onClose={() => rows.close(key)}
              />
            </RowEditor>
          </li>
        ))}
      </ul>
      {!showsNew &&
        (templates.length < rules.maxTrades ? (
          <button type="button" className="button button--quiet template-add" onClick={startAdding}>
            ＋ 新增工種
          </button>
        ) : (
          <p className="hint">最多 {rules.maxTrades} 個工種。</p>
        ))}
      {!rows.anyOpen && <RestoreExamples onRestore={restoreExamples} />}
    </main>
  )
}

export default TradeTemplates
