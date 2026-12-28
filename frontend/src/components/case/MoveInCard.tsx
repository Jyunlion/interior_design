import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router'
import { casePageApi } from '../../api/casePage.ts'
import { moveInApi } from '../../api/moveIn.ts'
import { errorMessage } from '../../api/request.ts'
import type { Case, CaseCrewAssignment, CaseMoveIn, CaseMoveInItem } from '../../api/types.ts'
import { formatDay, monthDay } from '../../lib/dateText.ts'
import { todayInTaipei } from '../../lib/format.ts'
import { moveInBasis, moveInBooking, moveInDay, moveInSection, moveInSummary } from '../../lib/moveIn.ts'
import { moveInMessage } from '../../lib/moveInMessage.ts'
import { moveInAnchor } from '../../lib/casePlaces.ts'
import { openFold } from '../../lib/openFold.ts'
import { revealWhenSettled } from '../../lib/reveal.ts'
import { useLoaded } from '../../lib/useLoaded.ts'
import { useRowEditors } from '../../lib/useRowEditors.ts'
import ErrorText from '../ErrorText.tsx'
import LoadRetryNotice from '../LoadRetryNotice.tsx'
import RowEditor from '../RowEditor.tsx'
import ShareActions from '../ShareActions.tsx'
import ArrangementRows from './ArrangementRows.tsx'
import MoveInForm from './MoveInForm.tsx'
import '../../styles/list-cards.css'
import '../../styles/move-in.css'

function dayNote(item: CaseMoveInItem, today: string): string {
  if (item.waiting?.length) {
    return `${item.waiting.join('、')}還沒排，排好就有日期`
  }
  if (item.fixed && !item.own) {
    return item.estimateOn ? `您改的，照排程是 ${formatDay(item.estimateOn)}` : '您改的'
  }
  return item.arranged ? '照工班排程' : moveInBasis(item, today).replace(/。$/, '')
}

function warning(item: CaseMoveInItem): string {
  if (item.fixed && item.on && item.estimateOn && item.on < item.estimateOn) {
    return `排程要到 ${formatDay(item.estimateOn)}才好，您定的日期比較早`
  }
  return item.was && item.was !== item.on ? `業主知道的是 ${monthDay(item.was)}` : ''
}

type Props = { caseData: Pick<Case, 'id' | 'name' | 'clientName'>; assignments: CaseCrewAssignment[] }

function MoveInCard({ caseData, assignments }: Props) {
  const caseId = caseData.id
  const loaded = useLoaded(`move-in:${caseId}`, () => casePageApi.moveIn(caseId))
  const { reload } = loaded
  const { hash, key: arrival } = useLocation()
  const listedWith = useRef(assignments)
  const rows = useRowEditors()
  const [error, setError] = useState('')
  const [sending, setSending] = useState('')
  const today = todayInTaipei()

  useEffect(() => {
    if (listedWith.current !== assignments) {
      listedWith.current = assignments
      reload()
    }
  }, [assignments, reload])

  const arrived = loaded.value !== null
  useEffect(() => {
    const card = arrived && hash === `#${moveInAnchor}` ? document.getElementById(moveInAnchor) : null
    if (!card) {
      return undefined
    }
    openFold(moveInAnchor)
    return revealWhenSettled(card)
  }, [arrived, hash, arrival])

  if (loaded.phase === 'failed') {
    return <LoadRetryNotice text={`「哪天可以搬進來」沒載入：${loaded.error}`} onRetry={reload} />
  }
  if (!loaded.value) {
    return null
  }
  const { shown, items, arrangements = [], progressToken } = loaded.value
  const listed = items.filter(({ hidden }) => !hidden)
  const hidden = items.filter((item) => item.hidden)
  if (!shown && !items.some(({ on }) => on)) {
    return null
  }

  async function run(change: () => Promise<CaseMoveIn>): Promise<boolean> {
    try {
      loaded.set(await change())
      setError('')
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    }
  }

  async function write() {
    try {
      setSending(progressToken || (await casePageApi.progressLink(caseId)).token)
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  async function change(item: CaseMoveInItem, input: Parameters<typeof moveInApi.change>[2]) {
    const saved = await run(() => moveInApi.change(caseId, item.key, input))
    if (saved) {
      rows.close(item.key)
    }
    return saved
  }

  return (
    <details id={moveInAnchor} className="fold-list move-in-card">
      <summary>
        <h2 className="fold-list__title">業主哪天可以搬進來</h2>
        <span className="muted">{shown ? moveInSummary(listed, today) : '還沒給業主看'}</span>
      </summary>
      <div className="move-in-card__state">
        <p>{shown ? '業主在進度頁看得到，排程改了會跟著改。' : '照排程先估好了，看過沒問題再給業主看。'}</p>
        <button type="button" className={`button button--small ${shown ? 'button--quiet' : 'button--secondary'}`} onClick={() => void run(() => moveInApi.show(caseId, !shown))}>
          {shown ? '不給業主看' : '給業主看'}
        </button>
      </div>
      <ul className="group">
        {listed.map((item) => {
          const alert = warning(item)
          const booking = moveInBooking(item, today)
          return (
            <li key={item.key} className="move-in-row">
              <div className="move-in-row__line">
                <div className="group__main">
                  <span className="group__title">{item.name}</span>
                  <span className={item.on ? 'move-in__day' : 'move-in__day move-in__day--open'}>{moveInDay(item, today)}</span>
                  <span className="muted">{[dayNote(item, today), booking && `提醒業主 ${booking}`].filter(Boolean).join('・')}</span>
                  {alert && <span className="text-warning">{alert}</span>}
                </div>
                <button type="button" className="button button--quiet button--small" aria-label={`改${item.name}`} aria-expanded={rows.isOpen(item.key)} onClick={() => rows.toggle(item.key)}>
                  {rows.isOpen(item.key) ? '收起' : '改'}
                </button>
              </div>
              <RowEditor rows={rows} row={item.key}>
                <MoveInForm item={item} onSave={(input) => change(item, input)} onDelete={item.own ? () => moveInApi.drop(caseId, item.key).then(loaded.set) : undefined} onClose={() => rows.close(item.key)} />
              </RowEditor>
            </li>
          )
        })}
      </ul>
      <ArrangementRows caseId={caseId} arrangements={arrangements} rows={rows} today={today} run={run} onChanged={loaded.set} />
      <div className="move-in-card__foot">
        {hidden.length > 0 && (
          <div className="move-in-card__hidden">
            <span className="muted">這案不列：</span>
            {hidden.map((item) => (
              <button key={item.key} type="button" className="chip-link" onClick={() => void run(() => moveInApi.change(caseId, item.key, { name: item.name, on: item.fixed ? (item.on ?? '') : '', hidden: false }))}>
                ＋ {item.name}
              </button>
            ))}
          </div>
        )}
        <RowEditor rows={rows} row="new">
          <MoveInForm
            onSave={async (input) => {
              const saved = await run(() => moveInApi.add(caseId, input))
              if (saved) {
                rows.close('new')
              }
              return saved
            }}
            onClose={() => rows.close('new')}
          />
        </RowEditor>
        <ErrorText message={error} reveal />
        {sending ? (
          <ShareActions
            token={sending}
            place={moveInSection}
            message={moveInMessage(caseData, listed, today, arrangements)}
            title={shown ? '傳給業主' : '傳給業主，進度頁也會開始顯示'}
            reveal
            onShared={() => void run(() => moveInApi.told(caseId))}
            onClose={() => setSending('')}
          />
        ) : (
          <div className="button-row button-row--split">
            {!rows.isOpen('new') && (
              <button type="button" className="button button--secondary button--small" onClick={() => rows.open('new')}>
                ＋ 加一項
              </button>
            )}
            <button type="button" className="button button--secondary button--small" disabled={listed.length === 0} onClick={() => void write()}>
              寫成 LINE 訊息
            </button>
          </div>
        )}
      </div>
    </details>
  )
}

export default MoveInCard
