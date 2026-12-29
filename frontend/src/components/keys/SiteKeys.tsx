import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router'
import { caseKeysApi } from '../../api/caseKeys.ts'
import { casePageApi } from '../../api/casePage.ts'
import { errorMessage } from '../../api/request.ts'
import type { Case, CaseCrewAssignment, CaseKey, CrewContact, KeyHolder, KeyKind } from '../../api/types.ts'
import { addDays, formatDay } from '../../lib/dateText.ts'
import { siteKeysAnchor } from '../../lib/casePlaces.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { handoversToPrepare, itemsText, keyCrew, recordedText, waitingHandovers, type HandoverItem, type HandoverToPrepare, type WaitingHandover } from '../../lib/keyHandovers.ts'
import { revealWhenSettled } from '../../lib/reveal.ts'
import { holderName, keyKinds } from '../../lib/siteKeys.ts'
import { useLoaded } from '../../lib/useLoaded.ts'
import ErrorText from '../ErrorText.tsx'
import LoadRetryNotice from '../LoadRetryNotice.tsx'
import KeyForm from './KeyForm.tsx'
import KeyRow from './KeyRow.tsx'
import WaitingHandoverCard from './WaitingHandoverCard.tsx'
import '../../styles/site-keys.css'

type Recorded = { keyId: number; text: string; moveIds: number[] }

const pairOf = ({ from, to }: Pick<WaitingHandover, 'from' | 'to'>) => [from.kind, from.name, to.kind, to.name].join('|')

type Props = { caseData: Case; visits: CaseCrewAssignment[]; contacts: CrewContact[]; onChanged?: () => void }

function SiteKeys({ caseData, visits, contacts, onChanged }: Props) {
  const today = todayInTaipei()
  const keys = useLoaded(`keys:${caseData.id}`, () => casePageApi.listCaseKeys(caseData.id))
  const [adding, setAdding] = useState<KeyKind | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [recorded, setRecorded] = useState<Recorded | null>(null)
  const [open, setOpen] = useState('')
  const section = useRef<HTMLElement>(null)
  const { hash, key: arrival } = useLocation()
  const ready = keys.value !== null
  const locked = Boolean(caseData.archivedAt)

  useEffect(() => {
    if (ready && hash === `#${siteKeysAnchor}` && section.current) {
      return revealWhenSettled(section.current)
    }
  }, [ready, hash, arrival])

  async function change(action: () => Promise<CaseKey[]>, done?: (keys: CaseKey[]) => Recorded): Promise<boolean> {
    setBusy(true)
    try {
      const latest = await action()
      keys.set(latest)
      setRecorded(done?.(latest) ?? null)
      setError('')
      onChanged?.()
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      keys.reload()
      return false
    } finally {
      setBusy(false)
    }
  }

  if (keys.phase === 'failed') {
    return <LoadRetryNotice text="工地鑰匙沒載入。" onRetry={keys.reload} />
  }
  const listed = keys.value ?? []
  if (!ready || (listed.length === 0 && (locked || caseData.acceptedAt))) {
    return null
  }
  const waiting = waitingHandovers(listed)
  const crewOf = (holder: KeyHolder) => keyCrew(holder, visits, contacts, today)
  const toPrepare = locked || recorded ? [] : handoversToPrepare(caseData.summary, listed)

  function recordedMoves(items: Pick<HandoverItem, 'keyId' | 'kind' | 'quantity'>[], to: KeyHolder) {
    return (latest: CaseKey[]): Recorded => ({
      keyId: items[0].keyId,
      text: recordedText(items, to),
      moveIds: latest.filter(({ id }) => items.some(({ keyId }) => keyId === id)).map(({ moves }) => moves[0].id),
    })
  }

  async function prepare({ from, to, keys: amounts }: Pick<HandoverToPrepare, 'from' | 'to' | 'keys'>): Promise<boolean> {
    const prepared = await change(() => caseKeysApi.prepare(caseData.id, { from, to, keys: amounts }))
    if (prepared) {
      setOpen(pairOf({ from, to }))
    }
    return prepared
  }

  function undo(moveIds: number[]) {
    void change(async () => {
      let latest = listed
      for (const id of moveIds) {
        latest = await caseKeysApi.undo(id)
      }
      return latest
    })
  }

  const handoversAt = (keyId: number) => (
    <>
      {recorded?.keyId === keyId && (
        <div className="notice site-keys__moved" role="status">
          <span>{recorded.text}</span>
          <button type="button" className="button button--quiet button--small" disabled={busy} onClick={() => undo(recorded.moveIds)}>
            復原
          </button>
        </div>
      )}
      {waiting
        .filter(({ items }) => items[0].keyId === keyId)
        .map((handover) => {
          const pair = pairOf(handover)
          const ids = handover.items.map(({ id }) => id)
          return (
            <WaitingHandoverCard
              key={pair}
              caseData={caseData}
              handover={handover}
              crewOf={crewOf}
              open={open === pair}
              busy={busy}
              locked={locked}
              onOpen={(shown) => setOpen(shown ? pair : '')}
              onReceived={() => {
                setOpen('')
                void change(() => caseKeysApi.received(caseData.id, ids), recordedMoves(handover.items, handover.to))
              }}
              onCancel={() => void change(() => caseKeysApi.cancel(caseData.id, ids))}
            />
          )
        })}
    </>
  )

  return (
    <section ref={section} id={siteKeysAnchor} className="site-keys" aria-labelledby="site-keys-title">
      <div className="site-keys__head">
        <h2 id="site-keys-title" className="section-title">
          鑰匙在誰手上
        </h2>
        {!locked && !adding && listed.length > 0 && (
          <button type="button" className="button button--secondary button--small" aria-label="新增鑰匙" onClick={() => setAdding('door')}>
            ＋ 新增
          </button>
        )}
      </div>
      {listed.length === 0 && !adding && (
        <div className="chip-row" role="group" aria-label="新增鑰匙">
          {keyKinds.map(({ kind, name }) => (
            <button key={kind} type="button" className="chip-link" onClick={() => setAdding(kind)}>
              ＋ {name}
            </button>
          ))}
        </div>
      )}
      {toPrepare.map((next) => (
        <div key={pairOf(next)} className="notice site-keys__moved">
          <span>
            {holderName(next.to)}{next.startsOn === today ? '今天' : next.startsOn === addDays(today, 1) ? '明天' : formatDay(next.startsOn)}進場，還沒跟{holderName(next.from)}拿{itemsText(next.items)}
          </span>
          <button type="button" className="button button--primary button--small" disabled={busy} onClick={() => void prepare(next)}>
            備好訊息
          </button>
        </div>
      ))}
      <ErrorText message={error} reveal />
      {adding && <KeyForm kind={adding} visits={visits} contacts={contacts} today={today} busy={busy} onClose={() => setAdding(null)} onSave={async (input) => {
        const saved = await change(() => caseKeysApi.add(caseData.id, input))
        if (saved) {
          setAdding(null)
        }
        return saved
      }} />}
      {listed.length > 0 && (
        <ul className="site-keys__list">
          {listed.map((item) => (
            <KeyRow
              key={item.id}
              itemKey={item}
              caseName={caseData.name}
              visits={visits}
              contacts={contacts}
              today={today}
              busy={busy}
              locked={locked}
              onMove={(quantity, from, to) => change(() => caseKeysApi.move(item.id, { quantity, from, to }), recordedMoves([{ keyId: item.id, kind: item.kind, quantity }], to))}
              onPrepare={(quantity, from, to) => prepare({ from, to, keys: [{ id: item.id, quantity }] })}
              handovers={handoversAt(item.id)}
              onUndo={(moveId) => undo([moveId])}
              onSave={({ kind, quantity, note }) => change(() => caseKeysApi.update(item.id, { kind, quantity, note }))}
              onDelete={async () => {
                keys.set(await caseKeysApi.remove(item.id))
                onChanged?.()
              }}
            />
          ))}
        </ul>
      )}
    </section>
  )
}

export default SiteKeys
