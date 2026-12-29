import { useState } from 'react'
import type { CaseCrewAssignment, CaseKey, CaseKeyInput, CrewContact, KeyHolder, KeyKind } from '../../api/types.ts'
import { keyKinds, maxKeyNote, maxKeyQuantity, withMe } from '../../lib/siteKeys.ts'
import { useGuardedClose, useKeepTyping } from '../../lib/unsavedEdits.ts'
import CountStepper from '../CountStepper.tsx'
import HolderPicker from './HolderPicker.tsx'

type Props = { editing?: CaseKey; kind?: KeyKind; visits: CaseCrewAssignment[]; contacts: CrewContact[]; today: string; busy: boolean; onSave: (input: CaseKeyInput) => Promise<boolean>; onClose: () => void }

function KeyForm({ editing, kind: chosen = 'door', visits, contacts, today, busy, onSave, onClose }: Props) {
  const [initial] = useState<CaseKeyInput>(() => ({ kind: editing?.kind ?? chosen, quantity: editing?.quantity ?? 1, note: editing?.note ?? '', holder: withMe }))
  const [input, setInput] = useState(initial)
  const set = (change: Partial<CaseKeyInput>) => setInput((current) => ({ ...current, ...change }))
  const { form, submit } = useKeepTyping({ value: input, saved: initial, what: '鑰匙', save: () => onSave(input) })
  const close = useGuardedClose(form, onClose)
  const unit = keyKinds.find(({ kind }) => kind === input.kind)?.unit

  return (
    <form ref={form} className="key-form stack" onSubmit={submit}>
      <div className="chip-row" role="group" aria-label="哪一種">
        {keyKinds.map(({ kind, name }) => (
          <button key={kind} type="button" className={`chip-link${kind === input.kind ? ' chip-link--active' : ''}`} aria-pressed={kind === input.kind} onClick={() => set({ kind })}>
            {name}
          </button>
        ))}
      </div>
      <CountStepper label="總共幾把" count={input.quantity} unit={unit} max={maxKeyQuantity} fewer="少一把" more="多一把" onChange={(quantity) => set({ quantity })} />
      {!editing && (
        <div className="field">
          <span>現在在誰那裡</span>
          <HolderPicker label="現在在誰那裡" visits={visits} contacts={contacts} today={today} chosen={input.holder} onChoose={(holder: KeyHolder) => set({ holder })} />
        </div>
      )}
      <label className="field">
        <span>備註（選填）</span>
        <input className="input" placeholder="例：後門、紅色圈" maxLength={maxKeyNote} value={input.note} onChange={(event) => set({ note: event.target.value })} />
      </label>
      <p className="hint">密碼不要寫在這裡，寫在案件資料的工地須知。</p>
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" onClick={close}>
          取消
        </button>
        <button type="submit" className="button button--primary" disabled={busy}>
          {editing ? '儲存' : '記下'}
        </button>
      </div>
    </form>
  )
}

export default KeyForm
