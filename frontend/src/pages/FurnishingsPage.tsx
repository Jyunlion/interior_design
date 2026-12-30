import { useState } from 'react'
import { useParams, useSearchParams } from 'react-router'
import { furnishingsApi } from '../api/furnishings.ts'
import { moveInApi } from '../api/moveIn.ts'
import { errorMessage } from '../api/request.ts'
import { selectionsApi } from '../api/selections.ts'
import type { CaseFurnishings, Furnishing, FurnishingInput } from '../api/types.ts'
import ActionBar from '../components/ActionBar.tsx'
import ErrorText from '../components/ErrorText.tsx'
import AddFurnishings from '../components/furnishings/AddFurnishings.tsx'
import FurnishingRow from '../components/furnishings/FurnishingRow.tsx'
import PlacementCard from '../components/furnishings/PlacementCard.tsx'
import LoadRetryNotice from '../components/LoadRetryNotice.tsx'
import MissingCasePage from '../components/MissingCasePage.tsx'
import EmptySketch, { type SketchRow } from '../components/EmptySketch.tsx'
import DesignIcon from '../components/DesignIcon.tsx'
import PageHeader from '../components/PageHeader.tsx'
import ShareActions from '../components/ShareActions.tsx'
import UndoNotice from '../components/UndoNotice.tsx'
import { todayInTaipei } from '../lib/format.ts'
import { hasAmounts, askClientMessage, furnishingTitle, keyedRooms, needsClientDates, placementBlocks, placementSummary, totalNotes, totals, totalText } from '../lib/furnishings.ts'
import { glideTo } from '../lib/reveal.ts'
import { useGuardedSend } from '../lib/unsavedEdits.ts'
import { useLoaded } from '../lib/useLoaded.ts'
import { useRowEditors } from '../lib/useRowEditors.ts'
import { useWhenRecorded } from '../lib/recorded.ts'
import '../styles/furnishings.css'
import { recordLinkSent } from '../lib/sentLinks.ts'

type Undoable = { label: string; done: string; undo: () => Promise<unknown> }

const title = '軟裝採購'

function Totals({ list }: { list: CaseFurnishings }) {
  const sums = totals(list.rooms)
  const { studio, client } = sums
  if (!hasAmounts(sums)) {
    return null
  }
  const lines = [
    { label: '向業主收', total: studio, own: false },
    { label: '業主自己買', total: client, own: true },
  ]
  return (
    <dl className="furnishing-totals">
      {lines.map(
        ({ label, total, own }) =>
          total && (
            <div key={label}>
              <dt>{label}</dt>
              <dd>
                <strong>{totalText(total, own)}</strong>
                {totalNotes(total).map((note) => (
                  <span key={note} className="muted">
                    {note}
                  </span>
                ))}
              </dd>
            </div>
          ),
      )}
    </dl>
  )
}

function CaseFurnishingList({ caseId }: { caseId: number }) {
  const [params] = useSearchParams()
  const { value: list, phase, missing, error: loadError, reload, set } = useLoaded(`furnishings:${caseId}`, () => furnishingsApi.get(caseId))
  const rows = useRowEditors()
  const [error, setError] = useState('')
  const [adding, setAdding] = useState(false)
  const [token, setToken] = useState('')
  const [undoable, setUndoable] = useState<Undoable | null>(null)
  const [undone, setUndone] = useState(0)
  useWhenRecorded(caseId, reload)

  async function run(action: () => Promise<unknown>): Promise<boolean> {
    try {
      const answer = await action()
      if (answer && typeof answer === 'object' && 'rooms' in answer) {
        set(answer as CaseFurnishings)
      } else {
        set(await furnishingsApi.get(caseId))
      }
      setError('')
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    }
  }

  async function runUndoable(action: () => Promise<unknown>, offered: Undoable) {
    if (await run(action)) {
      setUndoable(offered)
      setUndone((count) => count + 1)
    }
  }

  const askClient = useGuardedSend(async () => {
    try {
      setToken((await selectionsApi.selectionsLink(caseId)).token)
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    }
  })

  if (missing) {
    return <MissingCasePage title={title} />
  }
  const header = <PageHeader title={title} icon={<DesignIcon shape="furnishings" />} backTo={`/cases/${caseId}?tab=${params.get('from') === 'selections' ? 'selections' : 'design'}`} />
  if (!list) {
    return (
      <main className="page">
        {header}
        {phase === 'failed' ? <LoadRetryNotice text={`清單讀不到：${loadError}`} onRetry={reload} /> : <p className="muted">載入中…</p>}
      </main>
    )
  }

  const archived = Boolean(list.archived)
  const rooms = keyedRooms(list.rooms)
  const listed = rooms.flatMap(({ items }) => items)
  const unasked = listed.filter(({ item }) => item.state === 'unasked').length

  function show(item: Furnishing) {
    const found = listed.find((each) => each.item === item)
    if (!found) {
      return
    }
    if (!archived && !rows.isOpen(found.key)) {
      rows.open(found.key)
    }
    glideTo(document.getElementById(`furnishing-${found.key}`), { block: 'center' })
  }

  const inputOf = ({ space, name, selectionId, itemId, clientBuys, budget }: Furnishing): FurnishingInput => ({ space, name, selectionId, itemId, clientBuys, budget })

  return (
    <main className="page page--with-bar furnishings-page">
      {header}
      <p className="sheet-case">{list.caseName}</p>
      <ErrorText message={error} reveal />
      <PlacementCard
        placement={list.placement}
        blocks={placementBlocks(list.rooms, todayInTaipei())}
        summary={listed.length > 0 ? placementSummary(list.rooms) : null}
        undated={needsClientDates(list.rooms)}
        archived={archived}
        onDay={(on) => run(() => moveInApi.change(caseId, 'furniture', { name: list.placement.name, on, hidden: Boolean(list.placement.hidden) }).then(() => undefined))}
        onShow={show}
        onDateClientItems={() => void run(() => furnishingsApi.dateClientItems(caseId))}
      />
      {listed.length > 0 && <Totals list={list} />}
      {token && (
        <ShareActions
          reveal
          token={token}
          title="選材確認連結"
          message={askClientMessage(list, todayInTaipei())}
          onShared={() => void run(() => recordLinkSent(token))}
          onClose={() => setToken('')}
        />
      )}
      {undoable && (
        <UndoNotice
          reveal
          removal={{
            removedLabel: undoable.label,
            removals: undone,
            done: undoable.done,
            undo: () => {
              setUndoable(null)
              void run(undoable.undo)
            },
          }}
        />
      )}
      {listed.length === 0 && !adding && <EmptySketch title="還沒有要買的" rows={sampleRows} />}
      {adding && (
        <AddFurnishings
          list={list}
          onAdd={(input) => run(() => furnishingsApi.add(caseId, input))}
          onCount={(ids) => run(() => Promise.all(ids.map((id) => selectionsApi.setSelectionTrade(id, { trade: '軟裝' }))).then(() => undefined))}
          onClose={() => setAdding(false)}
        />
      )}
      {rooms.map((room) => (
        <section key={room.name} className="furnishing-room" aria-label={room.name || '沒寫哪一間'}>
          <h2 className="section-title">{room.name || '沒寫哪一間'}</h2>
          <ul className="group">
            {room.items.map(({ key, item }) => (
              <FurnishingRow
                key={key}
                rowKey={key}
                rows={rows}
                archived={archived}
                caseId={caseId}
                item={item}
                onBuyer={(clientBuys) => run(() => furnishingsApi.change(caseId, { ...inputOf(item), clientBuys }))}
                onBudget={(budget) => run(() => furnishingsApi.change(caseId, { ...inputOf(item), budget }))}
                onArrived={() => {
                  rows.close(key)
                  void runUndoable(() => selectionsApi.markMaterialOrderArrived(item.orderId ?? 0), { label: furnishingTitle(item), done: '已記到貨', undo: () => selectionsApi.reopenMaterialOrder(item.orderId ?? 0) })
                }}
                onDrop={() => {
                  rows.close(key)
                  void runUndoable(() => furnishingsApi.drop(caseId, inputOf(item)), { label: furnishingTitle(item), done: '已拿掉', undo: () => furnishingsApi.change(caseId, inputOf(item)) })
                }}
              />
            ))}
          </ul>
        </section>
      ))}
      {!archived && (!adding || unasked > 0) && (
        <ActionBar>
          {!adding && (
            <button type="button" className={`button ${unasked > 0 ? 'button--secondary' : 'button--primary'}`} onClick={() => setAdding(true)}>
              ＋ 列要買的
            </button>
          )}
          {unasked > 0 && (
            <button type="button" className={`button ${adding ? 'button--secondary' : 'button--primary'}`} onClick={() => askClient()}>
              請業主選（{unasked} 項）
            </button>
          )}
        </ActionBar>
      )}
    </main>
  )
}

const sampleRows: SketchRow[] = [
  { name: '客廳 三人沙發', detail: '業主自己買・預算 4 萬', end: '3/20 到貨' },
  { name: '餐廳 吊燈', detail: '2 款讓業主選', end: '等業主選' },
  { name: '主臥 窗簾', detail: '你買', end: '已到貨' },
]

function FurnishingsPage() {
  const { caseId } = useParams()
  return <CaseFurnishingList key={caseId} caseId={Number(caseId)} />
}

export default FurnishingsPage
