import { useState } from 'react'
import type { Selection } from '../../api/types.ts'
import { useKeepTyping } from '../../lib/unsavedEdits.ts'
import SelectionTradeField from '../SelectionTradeField.tsx'
import type { TradeNeeds } from './SelectionForm.tsx'
import { selectionsApi } from '../../api/selections.ts'
import { selectionTitle } from '../../lib/selectionDecisions.ts'

export type Run = (action: () => Promise<unknown>) => Promise<boolean>

type Props = Pick<TradeNeeds, 'scheduled' | 'suggest'> & { selection: Selection; run: Run; onClose: () => void }

function SelectionTradeEditor({ selection, scheduled, suggest, run, onClose }: Props) {
  const [trade, setTrade] = useState(selection.trade || suggest(selection))
  const [busy, setBusy] = useState(false)

  async function store(): Promise<boolean> {
    setBusy(true)
    const saved = await run(() => selectionsApi.setSelectionTrade(selection.id, { trade }))
    setBusy(false)
    if (saved) {
      onClose()
    }
    return saved
  }

  const { form, submit } = useKeepTyping({ value: trade, what: `${selectionTitle(selection)}的工種`, save: store })

  return (
    <form ref={form} className="stack" onSubmit={submit}>
      <SelectionTradeField value={trade} scheduled={scheduled} onChange={setTrade} />
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" disabled={busy} onClick={onClose}>
          取消
        </button>
        <button type="submit" className="button button--primary" disabled={busy}>
          儲存工種
        </button>
      </div>
    </form>
  )
}

export default SelectionTradeEditor
