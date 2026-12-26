import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router'
import { caseKeysApi } from '../../api/caseKeys.ts'
import { casePageApi } from '../../api/casePage.ts'
import { errorMessage } from '../../api/request.ts'
import type { Case, CaseCrewAssignment, CaseKey, CrewContact } from '../../api/types.ts'
import { siteKeysAnchor } from '../../lib/casePlaces.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { revealWhenSettled } from '../../lib/reveal.ts'
import { keysGivenMessage, moveDoneText } from '../../lib/siteKeys.ts'
import { useLoaded } from '../../lib/useLoaded.ts'
import ErrorText from '../ErrorText.tsx'
import LineShareLink from '../LineShareLink.tsx'
import LoadRetryNotice from '../LoadRetryNotice.tsx'
import KeyForm from './KeyForm.tsx'
import KeyRow from './KeyRow.tsx'
import '../../styles/site-keys.css'

type Props = { caseData: Case; visits: CaseCrewAssignment[]; contacts: CrewContact[]; onChanged?: () => void }

function SiteKeys({ caseData, visits, contacts, onChanged }: Props) {
  const today = todayInTaipei()
  const keys = useLoaded(`keys:${caseData.id}`, () => casePageApi.listCaseKeys(caseData.id))
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [moved, setMoved] = useState(0)
  const section = useRef<HTMLElement>(null)
  const { hash, key: arrival } = useLocation()
  const ready = keys.value !== null
  const locked = Boolean(caseData.archivedAt)

  useEffect(() => {
    if (ready && hash === `#${siteKeysAnchor}` && section.current) {
      return revealWhenSettled(section.current)
    }
  }, [ready, hash, arrival])

  async function change(action: () => Promise<CaseKey[]>, movedKey = 0): Promise<boolean> {
    setBusy(true)
    try {
      keys.set(await action())
      setMoved(movedKey)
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
  const movedKey = listed.find(({ id }) => id === moved)
  const lastMove = movedKey?.moves[0]
  const undo = (moveId: number) => void change(() => caseKeysApi.undo(moveId))

  return (
    <section ref={section} id={siteKeysAnchor} className="site-keys" aria-labelledby="site-keys-title">
      <div className="site-keys__head">
        <h2 id="site-keys-title" className="section-title">
          鑰匙在誰手上
        </h2>
        {!locked && !adding && (
          <button type="button" className="button button--secondary button--small" onClick={() => setAdding(true)}>
            記一種
          </button>
        )}
      </div>
      {listed.length === 0 && !adding && <p className="hint">記下鑰匙、磁扣在哪裡，師傅進場前一天會提醒你先交接。</p>}
      {movedKey && lastMove && (
        <div className="notice site-keys__moved" role="status">
          <span>{moveDoneText(lastMove, movedKey.kind)}</span>
          <span className="button-row">
            {lastMove.to.kind === 'crew' && (
              <LineShareLink className="button button--line button--small" message={keysGivenMessage(caseData.name, lastMove.to.name, movedKey.kind, lastMove.quantity)}>
                LINE 跟他說
              </LineShareLink>
            )}
            <button type="button" className="button button--quiet button--small" disabled={busy} onClick={() => undo(lastMove.id)}>
              復原
            </button>
          </span>
        </div>
      )}
      <ErrorText message={error} reveal />
      {adding && <KeyForm visits={visits} contacts={contacts} today={today} busy={busy} onClose={() => setAdding(false)} onSave={async (input) => {
        const saved = await change(() => caseKeysApi.add(caseData.id, input))
        if (saved) {
          setAdding(false)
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
              onMove={(quantity, from, to) => change(() => caseKeysApi.move(item.id, { quantity, from, to }), item.id)}
              onUndo={undo}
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
