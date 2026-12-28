import { useState } from 'react'
import type { CaseFurnishings, FurnishingsAddInput } from '../../api/types.ts'
import { namesToOffer } from '../../lib/furnishings.ts'
import { spaceChoices } from '../../lib/roomOffers.ts'
import { useKeepTyping } from '../../lib/unsavedEdits.ts'
import OpenedForm from '../OpenedForm.tsx'
import Segmented from '../Segmented.tsx'

const buyers = [
  { value: false, label: '我買' },
  { value: true, label: '業主自己買' },
]

type Props = {
  list: CaseFurnishings
  onAdd: (input: FurnishingsAddInput) => Promise<boolean>
  onCount: (selectionIds: number[]) => Promise<boolean>
  onClose: () => void
}

function AddFurnishings({ list, onAdd, onCount, onClose }: Props) {
  const rooms = spaceChoices([], list.spaces)
  const [space, setSpace] = useState(rooms[0])
  const [picked, setPicked] = useState<string[]>([])
  const [other, setOther] = useState('')
  const [clientBuys, setClientBuys] = useState(false)
  const [busy, setBusy] = useState(false)
  const typed = other.split(/[、,，\n]/u).map((name) => name.trim()).filter(Boolean)
  const names = [...new Set([...picked, ...typed])]

  async function store(): Promise<boolean> {
    if (names.length === 0) {
      return false
    }
    setBusy(true)
    const added = await onAdd({ space, names, clientBuys })
    setBusy(false)
    if (added) {
      setPicked([])
      setOther('')
    }
    return added
  }

  const { form, submit } = useKeepTyping({ value: names, saved: [], what: '要買的東西', save: store })

  return (
    <OpenedForm label="列要買的">
      <form ref={form} className="card stack furnishing-add" onSubmit={(event) => void submit(event)}>
        <div className="chip-row" role="group" aria-label="哪一間">
          {rooms.map((room) => (
            <button
              key={room}
              type="button"
              className={`chip-link${room === space ? ' chip-link--active' : ''}`}
              aria-pressed={room === space}
              onClick={() => {
                setSpace(room)
                setPicked([])
              }}
            >
              {room}
            </button>
          ))}
        </div>
        <div className="chip-row furnishing-add__names" role="group" aria-label={`${space}要買什麼`}>
          {namesToOffer(space, list).map((name) => {
            const chosen = picked.includes(name)
            return (
              <button key={name} type="button" className={`chip-link${chosen ? ' chip-link--active' : ''}`} aria-pressed={chosen} onClick={() => setPicked(chosen ? picked.filter((each) => each !== name) : [...picked, name])}>
                {chosen ? '✓ ' : ''}
                {name}
              </button>
            )
          })}
        </div>
        <label className="field">
          <span>其他</span>
          <input className="input" value={other} maxLength={200} placeholder="例：展示架、玄關畫" onChange={(event) => setOther(event.target.value)} />
        </label>
        <Segmented label="誰買" choices={buyers} value={clientBuys} onChoose={setClientBuys} />
        <div className="button-row button-row--split">
          <button type="button" className="button button--secondary" disabled={busy} onClick={onClose}>
            完成
          </button>
          <button type="submit" className="button button--primary" disabled={busy || names.length === 0}>
            {names.length > 0 ? `列入 ${names.length} 樣` : '列入'}
          </button>
        </div>
        {list.others.length > 0 && (
          <div className="furnishing-add__others stack">
            <p>選材裡還有這些，是軟裝就算進來：</p>
            <div className="chip-row">
              {list.others.map(({ location, item, selectionIds }) => (
                <button key={selectionIds[0]} type="button" className="chip-link" disabled={busy} onClick={() => void onCount(selectionIds)}>
                  ＋ {[location, item].filter(Boolean).join(' ')}
                </button>
              ))}
            </div>
          </div>
        )}
      </form>
    </OpenedForm>
  )
}

export default AddFurnishings
