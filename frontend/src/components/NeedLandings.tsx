import { useState } from 'react'
import type { LandingThing, Need, NeedLanding, NeedLandingInput } from '../api/types.ts'
import { changeText, groupedThings, kindName, likelyThings, thingKey, thingName } from '../lib/needLandings.ts'
import { needTitle } from '../lib/needs.ts'
import UndoNotice from './UndoNotice.tsx'
import '../styles/need-landings.css'

export type LandingCalls = {
  onLink: (thing: NeedLandingInput) => Promise<boolean>
  onUnlink: (landingId: number) => Promise<boolean>
  onChecked: (landingId: number) => Promise<boolean>
}

type Props = LandingCalls & { need: Need; things: LandingThing[] }

function LandedThing({ landing, busy, onUnlink, onChecked }: { landing: NeedLanding; busy: boolean; onUnlink: () => void; onChecked: () => void }) {
  const name = thingName(landing)
  const change = changeText(landing)
  return (
    <li>
      <div className="landing__main">
        <span className="landing__name">
          <span className="landing__kind">{kindName(landing)}</span> {name}
        </span>
        {landing.gone && <span className="text-warning">刪掉了，不算數</span>}
        {change && <span className="text-warning">改過：{change}</span>}
        {!landing.gone && !change && landing.facts.length > 0 && <span className="muted">{landing.facts.join('・')}</span>}
        {change && (
          <button type="button" className="button button--secondary button--small" aria-label={`${name}改過，還是做得到`} disabled={busy} onClick={onChecked}>
            還是做得到
          </button>
        )}
      </div>
      <button type="button" className="button button--quiet button--small" aria-label={`不接${name}`} disabled={busy} onClick={onUnlink}>
        拿掉
      </button>
    </li>
  )
}

function NeedLandings({ need, things, onLink, onUnlink, onChecked }: Props) {
  const [busy, setBusy] = useState(false)
  const [unlinked, setUnlinked] = useState<NeedLandingInput | null>(null)
  const landings = need.landings ?? []
  const likely = likelyThings(need, things)
  const groups = groupedThings(need, things)

  async function run(change: () => Promise<boolean>) {
    setBusy(true)
    setUnlinked(null)
    const changed = await change()
    setBusy(false)
    return changed
  }

  async function unlink({ id, kind, targetId, space, name, gone }: NeedLanding) {
    if ((await run(() => onUnlink(id))) && !gone) {
      setUnlinked({ kind, id: targetId, space, name })
    }
  }

  function choose(key: string) {
    const chosen = things.find((thing) => thingKey(thing) === key)
    if (chosen) {
      void run(() => onLink(chosen))
    }
  }

  return (
    <section className="landing stack" aria-label={`做在哪裡：${needTitle(need)}`}>
      <h4>做在哪裡</h4>
      {landings.length > 0 && (
        <ul className="landing__list">
          {landings.map((landing) => (
            <LandedThing key={landing.id} landing={landing} busy={busy} onUnlink={() => void unlink(landing)} onChecked={() => void run(() => onChecked(landing.id))} />
          ))}
        </ul>
      )}
      <UndoNotice removal={{ removedLabel: unlinked ? thingName(unlinked) : '', removals: 1, done: '已拿掉', undo: () => unlinked && void run(() => onLink(unlinked)) }} />
      {likely.length > 0 && (
        <div className="landing__likely" role="group" aria-label="可能是這些，點一下接上">
          {likely.map((thing) => (
            <button key={thingKey(thing)} type="button" className="chip-link" disabled={busy} onClick={() => void run(() => onLink(thing))}>
              ＋ {thingName(thing)}
              <span className="landing__kind">{kindName(thing)}</span>
            </button>
          ))}
        </div>
      )}
      {groups.length > 0 ? (
        <select className="input" aria-label={`${landings.length + likely.length > 0 ? '接到別的' : '接到定案的哪一項'}：${needTitle(need)}`} value="" disabled={busy} onChange={(event) => choose(event.target.value)}>
          <option value="">{landings.length + likely.length > 0 ? '接到別的…' : '接到定案的哪一項…'}</option>
          {groups.map(({ name, things: listed }) => (
            <optgroup key={name} label={name}>
              {listed.map((thing) => (
                <option key={thingKey(thing)} value={thingKey(thing)}>
                  {[thingName(thing), kindName(thing), ...thing.facts.slice(0, 2)].join('・')}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      ) : (
        landings.length === 0 && <p className="hint">列了選材、櫃體、插座、燈具、門、冷氣、軟裝或圖面後，就能接到這裡。</p>
      )}
      {landings.length === 0 && groups.length > 0 && <p className="hint">接上就算排進設計，開會時直接看到做在哪。</p>}
    </section>
  )
}

export default NeedLandings
