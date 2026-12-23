import UndoNotice from './UndoNotice.tsx'
import { useUndoableRemoval } from '../lib/useUndoableRemoval.ts'
import { useEffect, useState } from 'react'
import { errorMessage } from '../api/client.ts'
import ActionBar from './ActionBar.tsx'
import ErrorText from './ErrorText.tsx'
import PageHeader from './PageHeader.tsx'
import type { TradeLinesDraft } from '../lib/tradeLists.ts'
import { useKeepTyping } from '../lib/unsavedEdits.ts'

type Props = {
  title: string
  hint: string
  emptyText: string
  linesLabel: string
  rows: number
  load: () => Promise<TradeLinesDraft[]>
  save: (drafts: TradeLinesDraft[]) => Promise<TradeLinesDraft[] | { error: string }>
  restore: () => Promise<TradeLinesDraft[]>
}

function TradeLinesEditor({ title, hint, emptyText, linesLabel, rows, load, save, restore }: Props) {
  const [drafts, setDrafts] = useState<TradeLinesDraft[] | null>(null)
  const [stored, setStored] = useState(drafts)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  function showStored(next: TradeLinesDraft[]) {
    setDrafts(next)
    setStored(next)
  }

  useEffect(() => {
    load()
      .then(showStored)
      .catch((failure) => setError(errorMessage(failure)))
  }, [load])

  function change(next: TradeLinesDraft[]) {
    setDrafts(next)
    setNotice('')
  }

  const removal = useUndoableRemoval(drafts ?? [], change)

  function update(index: number, patch: Partial<TradeLinesDraft>) {
    change((drafts ?? []).map((draft, i) => (i === index ? { ...draft, ...patch } : draft)))
  }

  async function store(): Promise<boolean> {
    setBusy(true)
    try {
      const saved = await save(drafts ?? [])
      if ('error' in saved) {
        setError(saved.error)
        return false
      }
      showStored(saved)
      setError('')
      setNotice('已儲存，之後排工班會用新的清單；排好的工班不會變。')
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    } finally {
      setBusy(false)
    }
  }

  const { form, submit } = useKeepTyping({ value: drafts, saved: stored, what: title, save: store })

  async function restoreDefaults() {
    setBusy(true)
    try {
      showStored(await restore())
      setError('')
      setNotice('已恢復預設內容。')
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="page page--with-bar">
      <PageHeader title={title} backTo="/studio" />
      <p className="hint">{hint}</p>
      {drafts === null ? (
        <>
          <ErrorText message={error} />
          {!error && <p className="muted">載入中…</p>}
        </>
      ) : (
        <form ref={form} className="stack" onSubmit={submit}>
          {drafts.length === 0 && <p className="muted">{emptyText}</p>}
          {drafts.map((draft, index) => (
            <fieldset className="fieldset stack" key={index}>
              <legend>{draft.trade.trim() || '新工種'}</legend>
              <label className="field">
                <span>工種</span>
                <input className="input" value={draft.trade} maxLength={20} placeholder="例：水電" onChange={(e) => update(index, { trade: e.target.value })} />
              </label>
              <label className="field">
                <span>{linesLabel}</span>
                <textarea className="input" rows={rows} value={draft.text} onChange={(e) => update(index, { text: e.target.value })} />
              </label>
              <button
                type="button"
                className="button button--danger-text button--small"
                aria-label={`刪除這個工種${draft.trade.trim() && `：${draft.trade.trim()}`}`}
                onClick={() => removal.remove(draft, draft.trade.trim() || (draft.text.trim() ? '沒有名稱的工種' : ''))}
              >
                刪除這個工種
              </button>
            </fieldset>
          ))}
          <UndoNotice removal={removal} />
          <button type="button" className="button button--quiet" onClick={() => change([...drafts, { trade: '', text: '' }])}>
            ＋ 新增工種
          </button>
          <button type="button" className="button button--secondary button--block" disabled={busy} onClick={restoreDefaults}>
            恢復預設內容
          </button>
          <ErrorText message={error} reveal />
          <ActionBar status={notice}>
            <button className="button button--primary" type="submit" disabled={busy}>
              儲存
            </button>
          </ActionBar>
        </form>
      )}
    </main>
  )
}

export default TradeLinesEditor
