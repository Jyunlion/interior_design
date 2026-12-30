import { useState, type FormEvent } from 'react'
import { showroomApi } from '../../api/showroom.ts'
import { errorMessage } from '../../api/request.ts'
import type { Showroom } from '../../api/types.ts'
import { vendorChoices } from '../../lib/borrowedSamples.ts'
import { placeKey } from '../../lib/selections.ts'
import { ownRow, planRows, tripDays, tripOf, type PlanRow } from '../../lib/showroom.ts'
import { usualItems } from '../../lib/selectionForm.ts'
import { useKeepTyping } from '../../lib/unsavedEdits.ts'
import { useSingleRun } from '../../lib/useSingleRun.ts'
import { useUndoableUpdate } from '../../lib/useUndoableRemoval.ts'
import ActionBar from '../ActionBar.tsx'
import CaseRoomPicks from '../case/CaseRoomPicks.tsx'
import ErrorText from '../ErrorText.tsx'
import AwayWarning from '../AwayWarning.tsx'
import UndoNotice from '../UndoNotice.tsx'

type Props = { caseId: number; room: Showroom; onPlanned: () => void }

const longestShop = 50
const longestPlace = 200

function PlanRowLine({ row, stops, onChange }: { row: PlanRow; stops: string[]; onChange: (change: Partial<PlanRow>) => void }) {
  return (
    <li className={`showroom-plan__row${row.picked ? ' showroom-plan__row--picked' : ''}`}>
      <button type="button" className="showroom-plan__pick" aria-pressed={row.picked} onClick={() => onChange({ picked: !row.picked })}>
        <span className="showroom-plan__words">
          <strong>{row.title}</strong>
          <span className="muted">{row.detail}</span>
        </span>
        <span className="showroom-plan__state" aria-hidden="true">
          {row.picked ? '✓ 要挑' : '＋ 加入'}
        </span>
      </button>
      {row.picked && stops.length > 1 && (
        <label className="showroom-plan__stop">
          <span>在哪家看</span>
          <select className="input" aria-label={`在哪家看：${row.title}`} value={stops.includes(row.stop) ? row.stop : ''} onChange={(event) => onChange({ stop: event.target.value })}>
            <option value="">每家都看</option>
            {stops.map((stop) => (
              <option key={stop}>{stop}</option>
            ))}
          </select>
        </label>
      )}
    </li>
  )
}

function TripPlan({ caseId, room, onPlanned }: Props) {
  const [day, setDay] = useState(room.trip && room.trip.day >= room.day ? room.trip.day : room.day)
  const [stops, setStops] = useState(room.trip?.stops ?? [])
  const [rows, setRows] = useState(() => planRows(room))
  const [shop, setShop] = useState('')
  const [own, setOwn] = useState({ location: '', item: '' })
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')
  const { busy, run } = useSingleRun()
  const removal = useUndoableUpdate(stops, setStops)
  const [addOpen, setAddOpen] = useState(() => !rows.some((row) => row.open))
  const open = rows.filter((row) => row.open)
  const settled = rows.filter((row) => !row.open)
  const picked = rows.filter((row) => row.picked)
  const offeredShops = vendorChoices(room.vendors.filter((vendor) => !stops.includes(vendor)), shop)

  async function save(): Promise<boolean> {
    if (picked.length === 0) {
      setError('至少選一項這趟要挑的')
      return false
    }
    let done = false
    await run(async () => {
      try {
        await showroomApi.plan(caseId, tripOf(day, stops, stops.length === 1 ? rows.map((row) => ({ ...row, stop: stops[0] })) : rows))
        setSaved(true)
        setError('')
        done = true
      } catch (failure) {
        setError(errorMessage(failure))
      }
    })
    return done
  }

  const typed = { day, stops, picks: rows.map(({ key, picked: chosen, stop }) => [key, chosen, stop]), shop: shop.trim(), own }
  const [opened] = useState(typed)
  const { form } = useKeepTyping<HTMLDivElement>({ value: saved ? opened : typed, saved: opened, what: '這趟要挑的', save })

  async function finish() {
    if (await save()) {
      onPlanned()
    }
  }

  function addShop(name: string) {
    const shopName = name.trim()
    if (shopName) {
      setStops((current) => (current.includes(shopName) ? current : [...current, shopName]))
      setShop('')
    }
  }

  function addOwn(event: FormEvent) {
    event.preventDefault()
    const item = { location: own.location.trim(), item: own.item.trim(), stop: '' }
    if (item.item === '') {
      return
    }
    const key = placeKey(item)
    setRows((current) => (current.some((row) => row.key === key) ? current.map((row) => (row.key === key ? { ...row, picked: true } : row)) : [...current, ownRow(item)]))
    setOwn({ location: own.location, item: '' })
  }

  const listOf = (listed: PlanRow[]) => (
    <ul className="showroom-plan__list">
      {listed.map((row) => (
        <PlanRowLine key={row.key} row={row} stops={stops} onChange={(change) => setRows((current) => current.map((other) => (other.key === row.key ? { ...other, ...change } : other)))} />
      ))}
    </ul>
  )

  return (
    <div ref={form} className="showroom-plan">
      <section className="stack" aria-label="哪一天去">
        <h2>哪一天去</h2>
        <div className="showroom-plan__days">
          {tripDays(room.day).map(({ label, day: on }) => (
            <button key={on} type="button" className={`chip-link${day === on ? ' chip-link--active' : ''}`} aria-pressed={day === on} onClick={() => setDay(on)}>
              {label}
            </button>
          ))}
          <input className="input" type="date" aria-label="哪一天去" required value={day} min={room.day} onChange={(event) => setDay(event.target.value || room.day)} />
        </div>
        <AwayWarning day={day} />
      </section>

      <section className="stack" aria-label="去哪幾家">
        <h2>去哪幾家</h2>
        {stops.length > 0 && (
          <ol className="showroom-plan__stops">
            {stops.map((stop) => (
              <li key={stop}>
                <strong>{stop}</strong>
                <button type="button" className="button button--quiet button--small" aria-label={`不去：${stop}`} onClick={() => removal.remove(stop, stop)}>
                  不去
                </button>
              </li>
            ))}
          </ol>
        )}
        <UndoNotice removal={{ ...removal, done: '不去了' }} />
        {offeredShops.length > 0 && (
          <div className="chip-row" role="group" aria-label="用過的廠商">
            {offeredShops.map((vendor) => (
              <button key={vendor} type="button" className="chip-link" aria-label={`＋ ${vendor}`} onClick={() => addShop(vendor)}>
                ＋ {vendor}
              </button>
            ))}
          </div>
        )}
        <form
          className="showroom-plan__add"
          onSubmit={(event) => {
            event.preventDefault()
            addShop(shop)
          }}
        >
          <input className="input" aria-label="店名" placeholder="其他店名，或打幾個字找" value={shop} maxLength={longestShop} autoComplete="off" enterKeyHint="done" onChange={(event) => setShop(event.target.value)} />
          <button type="submit" className="button button--secondary" aria-label="加這家店" disabled={shop.trim() === ''}>
            加
          </button>
        </form>
      </section>

      <section className="stack" aria-label="要挑什麼">
        <h2>
          要挑什麼 <span className="muted">{picked.length} 項</span>
        </h2>
        {open.length > 0 ? listOf(open) : <p className="empty">選材都定了，或還沒列過。在下面加這趟要挑的。</p>}
        <details className="showroom-plan__more" open={addOpen} onToggle={(event) => setAddOpen(event.currentTarget.open)}>
          <summary>＋ 加清單上沒有的</summary>
          <form className="showroom-plan__own" aria-label="加一項要挑的" onSubmit={addOwn}>
            <CaseRoomPicks caseId={caseId} value={own.location} onPick={(location) => setOwn({ ...own, location })} />
            <div className="chip-row" role="group" aria-label="常挑的項目">
              {usualItems.map((item) => (
                <button key={item} type="button" className={`chip-link${own.item === item ? ' chip-link--active' : ''}`} aria-pressed={own.item === item} onClick={() => setOwn({ ...own, item })}>
                  {item}
                </button>
              ))}
            </div>
            <div className="showroom-plan__pair">
              <input className="input" aria-label="位置" placeholder="位置，例：客浴" value={own.location} maxLength={longestPlace} autoComplete="off" onChange={(event) => setOwn({ ...own, location: event.target.value })} />
              <input className="input" aria-label="項目" placeholder="項目，例：地磚" value={own.item} maxLength={longestPlace} autoComplete="off" enterKeyHint="done" onChange={(event) => setOwn({ ...own, item: event.target.value })} />
              <button type="submit" className="button button--secondary" aria-label="加這一項" disabled={own.item.trim() === ''}>
                加
              </button>
            </div>
          </form>
        </details>
        {settled.length > 0 && (
          <details className="showroom-plan__more">
            <summary>已經定的 {settled.length} 項</summary>
            {listOf(settled)}
          </details>
        )}
      </section>
      <ErrorText message={error} reveal />
      <ActionBar>
        <button type="button" className="button button--primary" disabled={busy} onClick={() => void finish()}>
          {day === room.day ? '開始挑' : '存好這趟'}（{picked.length} 項）
        </button>
      </ActionBar>
    </div>
  )
}

export default TripPlan
