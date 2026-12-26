import { useState } from 'react'
import { laterItemsApi } from '../api/laterItems.ts'
import type { LaterItems } from '../api/types.ts'
import { duplicateItem, toDraftItems, type DraftItem } from '../lib/items.ts'
import { laterGroups } from '../lib/laterItems.ts'
import { useDialogKeys } from '../lib/useDialogKeys.ts'
import { useLoaded } from '../lib/useLoaded.ts'
import LoadRetryNotice from './LoadRetryNotice.tsx'
import PickLines from './PickLines.tsx'
import '../styles/add-items.css'

type Props = { caseId: number; known: LaterItems | null; items: DraftItem[]; onAdd: (items: DraftItem[]) => void; onClose: () => void }

function LaterItemsSheet({ caseId, known, items, onAdd, onClose }: Props) {
  const loaded = useLoaded(known ? null : `later:${caseId}`, () => laterItemsApi.list(caseId))
  const later = known ?? loaded.value
  const sheet = useDialogKeys<HTMLDivElement>({ Escape: onClose })

  return (
    <>
      <button type="button" className="sheet-backdrop" aria-label="關閉之後再做的項目" onClick={onClose} />
      <div ref={sheet} className="sheet measured-sheet" role="dialog" aria-modal="true" aria-label="加入之後再做的項目" tabIndex={-1}>
        <div className="sheet__header sheet__header--title">
          <h2 className="sheet__title">加入之後再做的項目</h2>
          <button type="button" className="button button--secondary" onClick={onClose}>
            關閉
          </button>
        </div>
        {!later && (loaded.phase === 'failed' ? <LoadRetryNotice text={`之後再做的項目沒載入：${loaded.error}`} onRetry={loaded.reload} /> : <p className="muted">載入中…</p>)}
        {later && <Picker later={later} items={items} onAdd={onAdd} />}
      </div>
    </>
  )
}

function Picker({ later, items, onAdd }: { later: LaterItems; items: DraftItem[]; onAdd: (items: DraftItem[]) => void }) {
  const [groups] = useState(() => laterGroups(later).map(({ title, items: waiting }) => ({ title, lines: toDraftItems(waiting.map(({ item }) => item)) })))
  const [picked, setPicked] = useState<string[]>([])

  function toggle(keys: string[], on: boolean) {
    setPicked((current) => (on ? [...new Set([...current, ...keys])] : current.filter((key) => !keys.includes(key))))
  }

  function add() {
    onAdd(groups.flatMap(({ lines }) => lines).filter(({ key }) => picked.includes(key)).map(duplicateItem))
  }

  if (groups.length === 0) {
    return <p className="empty">沒有還在等的項目。在報價試算時選「之後再做」的項目會記在這裡。</p>
  }
  return (
    <>
      <p className="hint">數量和單價是當時報的，加入後記得確認。</p>
      {groups.map(({ title, lines }) => (
        <PickLines key={title} title={title} lines={lines} items={items} picked={picked} onToggle={toggle} />
      ))}
      <div className="measured-sheet__footer">
        <button type="button" className="button button--primary button--block" disabled={picked.length === 0} onClick={add}>
          {picked.length > 0 ? `加入 ${picked.length} 項` : '先勾選要加入的項目'}
        </button>
      </div>
    </>
  )
}

export default LaterItemsSheet
