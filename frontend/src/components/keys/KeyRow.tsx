import { useState, type ReactNode } from 'react'
import type { CaseCrewAssignment, CaseKey, CaseKeyInput, CrewContact, KeyHolder, KeyHolding } from '../../api/types.ts'
import { formatNearDateTime } from '../../lib/format.ts'
import { promisedBy, someoneToTell } from '../../lib/keyHandovers.ts'
import { heldSince, holderName, keyCount, keyName, moveText, returnKeysMessage, withMe } from '../../lib/siteKeys.ts'
import CountStepper from '../CountStepper.tsx'
import LineShareLink from '../LineShareLink.tsx'
import { useRowMenu } from '../useRowMenu.tsx'
import HolderPicker from './HolderPicker.tsx'
import KeyForm from './KeyForm.tsx'

type Shared = { caseName: string; visits: CaseCrewAssignment[]; contacts: CrewContact[]; today: string; busy: boolean; locked: boolean }

type HoldingProps = Shared & { itemKey: CaseKey; holding: KeyHolding; onMove: (quantity: number, from: KeyHolder, to: KeyHolder) => Promise<boolean>; onPrepare: (quantity: number, from: KeyHolder, to: KeyHolder) => Promise<boolean> }

function HoldingRow({ itemKey: { kind, handovers }, holding, caseName, visits, contacts, today, busy, locked, onMove, onPrepare }: HoldingProps) {
  const { holder, quantity, collect } = holding
  const [giving, setGiving] = useState(0)
  const who = holderName(holder)
  const what = `${keyName(kind)}（${who}）`
  const free = quantity - promisedBy(holder, handovers)
  const count = Math.min(giving, free)

  async function give(to: KeyHolder, amount: number) {
    const record = someoneToTell(holder, to) ? onPrepare : onMove
    if (await record(amount, holder, to)) {
      setGiving(0)
    }
  }

  return (
    <li className={`key-holding${collect ? ' key-holding--collect' : ''}`}>
      <div className="key-holding__line">
        <span className="key-tag">{who}</span>
        <span className="key-holding__text">
          <strong>{keyCount(kind, quantity)}</strong>
          <span className="muted">{collect ? '做完了，還沒還' : heldSince(holding, today)}</span>
        </span>
        {!locked && free > 0 && (
          <button type="button" className="button button--secondary button--small" aria-expanded={giving > 0} aria-label={`${giving > 0 ? '先不交' : '交給別人'}：${what}`} onClick={() => setGiving(giving > 0 ? 0 : holder.kind === 'me' ? 1 : free)}>
            {giving > 0 ? '先不交' : '交給…'}
          </button>
        )}
      </div>
      {collect && !locked && giving === 0 && (
        <div className="button-row">
          <LineShareLink className="button button--line button--small" label={`LINE 請${who}還${keyName(kind)}`} message={returnKeysMessage(caseName, holder.name, kind, free)}>
            LINE 請他還
          </LineShareLink>
          <button type="button" className="button button--secondary button--small" disabled={busy} aria-label={`收回來了：${what}`} onClick={() => void onMove(free, holder, withMe)}>
            收回來了
          </button>
        </div>
      )}
      {count > 0 && (
        <div className="key-holding__give stack">
          {free > 1 && <CountStepper label="交幾把" count={count} unit={keyCount(kind, 0).split(' ')[1]} max={free} fewer="少交一把" more="多交一把" onChange={setGiving} />}
          <HolderPicker label={`把${what}交給誰`} visits={visits} contacts={contacts} today={today} except={holder} disabled={busy} onChoose={(to) => void give(to, count)} />
        </div>
      )}
    </li>
  )
}

type Props = Shared & {
  itemKey: CaseKey
  onMove: HoldingProps['onMove']
  onPrepare: HoldingProps['onPrepare']
  handovers: ReactNode
  onUndo: (moveId: number) => void
  onSave: (input: CaseKeyInput) => Promise<boolean>
  onDelete: () => Promise<unknown>
}

function KeyRow({ itemKey, onMove, onPrepare, handovers, onUndo, onSave, onDelete, ...shared }: Props) {
  const [editing, setEditing] = useState(false)
  const { kind, quantity, note, holdings, moves } = itemKey
  const label = `${keyName(kind)} ${keyCount(kind, quantity)}`
  const { menu, confirm } = useRowMenu({
    subject: label,
    bare: true,
    actions: [{ label: '改數量或備註', onSelect: () => setEditing(true) }],
    remove: { label, consequence: '交接紀錄也會一起刪掉。', onDelete },
  })
  if (editing) {
    return (
      <li className="key-row">
        <KeyForm editing={itemKey} visits={shared.visits} contacts={shared.contacts} today={shared.today} busy={shared.busy} onSave={async (input) => {
          const saved = await onSave(input)
          if (saved) {
            setEditing(false)
          }
          return saved
        }} onClose={() => setEditing(false)} />
      </li>
    )
  }
  return (
    <li className="key-row">
      <div className="card-head">
        <h3 className="key-row__name">
          {keyName(kind)}
          {note && <span className="muted">（{note}）</span>}
        </h3>
        <span className="muted">共 {keyCount(kind, quantity)}</span>
        {!shared.locked && menu}
      </div>
      {confirm}
      <ul className="key-row__holdings">
        {holdings.map((holding) => (
          <HoldingRow key={`${holding.holder.kind}-${holding.holder.name}`} itemKey={itemKey} holding={holding} onMove={onMove} onPrepare={onPrepare} {...shared} />
        ))}
      </ul>
      {handovers}
      {moves.length > 1 && (
        <details className="key-row__moves">
          <summary>交接紀錄（{moves.length}）</summary>
          <ol>
            {moves.map((move, index) => (
              <li key={move.id}>
                <span>
                  <span className="muted">{formatNearDateTime(move.movedAt)}</span> {moveText(move, kind)}
                </span>
                {index === 0 && !shared.locked && (
                  <button type="button" className="button button--quiet button--small" disabled={shared.busy} aria-label={`復原：${moveText(move, kind)}`} onClick={() => onUndo(move.id)}>
                    復原
                  </button>
                )}
              </li>
            ))}
          </ol>
        </details>
      )}
    </li>
  )
}

export default KeyRow
