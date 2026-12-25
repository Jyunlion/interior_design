import { useState } from 'react'
import { useKeepTyping } from '../../lib/unsavedEdits.ts'
import SpotNameField from './SpotNameField.tsx'

type Props = { caseId: number; used: string[]; name: string; onSave: (name: string) => Promise<boolean>; onCancel: () => void }

function SpotRename({ caseId, used, name, onSave, onCancel }: Props) {
  const [typed, setTyped] = useState(name)
  const ready = typed.trim() !== ''
  const { form, submit } = useKeepTyping({ value: typed, what: '角度名稱', save: async () => ready && onSave(typed.trim()) })
  return (
    <form ref={form} className="card stack" onSubmit={submit}>
      <SpotNameField caseId={caseId} used={used} value={typed} onChange={setTyped} />
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" onClick={onCancel}>
          取消
        </button>
        <button type="submit" className="button button--primary" disabled={!ready}>
          儲存
        </button>
      </div>
    </form>
  )
}

export default SpotRename
