import { type ReactNode, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { acceptanceApi } from '../../api/acceptance.ts'
import { acceptancePath, type PathStep, stepNow, stepPanelId } from '../../lib/acceptancePath.ts'
import { api } from '../../api/client.ts'
import { punchWalkApi } from '../../api/punchWalk.ts'
import type { AcceptanceLink, Case, CaseClientTodo, CaseHandover, PunchDispatch, PunchItem, PunchRoom } from '../../api/types.ts'
import { acceptanceReminderMessage, waitedTooLong } from '../../lib/clientReminders.ts'
import { handoverAnchor } from '../../lib/handover.ts'
import { awaitingConfirmation, dispatchPlace, openItemsByTrade, punchMessage, tradeWho } from '../../lib/punch.ts'
import { punchDrafts } from '../../lib/punchWalk.ts'
import { shareUrl } from '../../lib/share.ts'
import { useGuardedSend } from '../../lib/unsavedEdits.ts'
import { useWhenRecorded } from '../../lib/recorded.ts'
import { useFreshLoad } from '../../lib/useFreshLoad.ts'
import { walkPath } from '../../lib/usePunchWalk.ts'
import { useUnsavedDrafts } from '../../lib/useUnsavedDrafts.ts'
import ActionBar from '../ActionBar.tsx'
import ClientWaitReminder from '../ClientWaitReminder.tsx'
import EmptySketch, { type SketchRow } from '../EmptySketch.tsx'
import ErrorText from '../ErrorText.tsx'
import OpenedForm from '../OpenedForm.tsx'
import ShareActions from '../ShareActions.tsx'
import QuickIcon from '../quick/QuickIcon.tsx'
import PlanSpots from '../plan/PlanSpots.tsx'
import AcceptancePanel from './AcceptancePanel.tsx'
import AcceptanceSteps from './AcceptanceSteps.tsx'
import CaseRepairs from './CaseRepairs.tsx'
import ClientDefects from './ClientDefects.tsx'
import PunchBoard from './PunchBoard.tsx'
import PunchForm from './PunchForm.tsx'
import SignedAcceptance from './SignedAcceptance.tsx'
import '../../styles/punch-board.css'
import { casePageApi } from '../../api/casePage.ts'
import { punchApi } from '../../api/punch.ts'
import { errorMessage } from '../../api/request.ts'
import { recordLinkSent } from '../../lib/sentLinks.ts'

type Props = { caseData: Case; onChanged: () => void; handover?: CaseHandover | null; children?: (place: { shown: boolean; leads: boolean }) => ReactNode }

function linkedStep(hash: string, state: unknown): PathStep | undefined {
  if (hash === `#${handoverAnchor}`) {
    return 'handover'
  }
  return hash.startsWith('#punch-') || (state as { punchItem?: number } | null)?.punchItem ? 'fix' : undefined
}

const sampleRows: SketchRow[] = [
  { name: '主臥 門片刮傷', detail: '油漆・師傅已修好', done: true },
  { name: '玄關 抽屜卡住', detail: '木作・等師傅處理', done: false },
  { name: '客浴 矽利康沒收乾淨', detail: '泥作・等師傅處理', done: false },
]

function PunchTab({ caseData, onChanged, handover = null, children }: Props) {
  const [items, setItems] = useState<PunchItem[]>([])
  const [rooms, setRooms] = useState<PunchRoom[]>([])
  const [loaded, setLoaded] = useState(false)
  const [link, setLink] = useState<AcceptanceLink | null>(null)
  const [dispatched, setDispatched] = useState<PunchDispatch & { tradeKey: string } | null>(null)
  const [error, setError] = useState('')
  const [acceptanceTodo, setAcceptanceTodo] = useState<CaseClientTodo | null | undefined>(undefined)
  const { hash, state } = useLocation()
  const [picked, setPicked] = useState<PathStep | undefined>(() => linkedStep(hash, state))
  const [start, setStart] = useState<PathStep>()
  const [adding, setAdding] = useState(false)
  const [added, setAdded] = useState(0)
  const unsaved = punchDrafts(useUnsavedDrafts(), caseData.id).length

  const { load: loadItems } = useFreshLoad(
    caseData.id,
    () => Promise.all([casePageApi.listPunchItems(caseData.id), punchWalkApi.rooms(caseData.id)]),
    ([listed, places]) => {
      setItems(listed)
      setRooms(places)
      setLoaded(true)
    },
    (failure) => setError(errorMessage(failure)),
  )
  useWhenRecorded(caseData.id, loadItems)
  const { load: loadAcceptance, changed: acceptanceChanged } = useFreshLoad(
    caseData.id,
    () => api.clientTodos(caseData.id),
    (todos) => setAcceptanceTodo(todos.find((todo) => todo.kind === 'acceptance') ?? null),
    () => setAcceptanceTodo(null),
  )

  const refresh = () => {
    void loadItems()
    void loadAcceptance()
    onChanged()
  }

  async function run(action: () => Promise<unknown>): Promise<boolean> {
    setError('')
    try {
      await action()
      refresh()
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    }
  }

  const handleLink = useGuardedSend(async () => {
    try {
      setLink(await acceptanceApi.link(caseData.id))
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    }
  })

  async function recordReminder() {
    try {
      const reminder = await api.recordAcceptanceReminder(caseData.id)
      setAcceptanceTodo((current) => current && { ...current, lastRemindedAt: reminder.lastRemindedAt ?? undefined, remindCount: reminder.remindCount })
      acceptanceChanged()
      setError('')
      onChanged()
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  const handleDispatch = useGuardedSend(async (tradeKey: string) => {
    try {
      setDispatched({ ...(await punchApi.dispatchPunchTrade(caseData.id, tradeKey)), tradeKey })
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    }
  })

  const tradeGroups = openItemsByTrade(items)
  const dispatchedGroup = dispatched && tradeGroups.find((group) => group.tradeKey === dispatched.tradeKey)
  const reported = awaitingConfirmation(items).length
  const toFix = items.filter((item) => item.status === 'open').length - reported
  const editable = !caseData.archivedAt

  const waitingForClient = Boolean(acceptanceTodo?.token) && !acceptanceTodo?.unsent
  const path = acceptancePath({ items, acceptedAt: caseData.acceptedAt, waitingForClient, handover })
  const now = stepNow(path)
  const known = loaded && acceptanceTodo !== undefined
  if (known && start === undefined) {
    setStart(now ?? 'handover')
  }
  const shown = picked ?? (start && now === 'fix' ? now : start)
  const allFixed = items.length > 0 && toFix + reported === 0
  const toAcceptance = allFixed && now === 'accept'

  function show(step: PathStep) {
    setPicked(step)
    window.scrollTo?.({ top: Math.min(window.scrollY, document.querySelector<HTMLElement>('.acceptance-steps')?.offsetTop ?? 0) })
  }

  function startAdding() {
    setAdded(0)
    setAdding(true)
  }

  return (
    <section className="stack">
      <ErrorText message={error} reveal />
      {!caseData.acceptedAt && <ClientDefects of={caseData} items={items} onChanged={refresh} />}
      <CaseRepairs caseData={caseData} onChanged={onChanged} />
      <AcceptanceSteps path={path} now={known ? now : undefined} shown={shown} onShow={show} />
      <div id={stepPanelId('fix')} className="stack" hidden={shown !== 'fix'}>
        <h2 className="section-title">
          <span>缺失</span>
          {!adding && (
            <button type="button" className="button button--secondary button--small" onClick={startAdding}>
              新增缺失
            </button>
          )}
        </h2>
        {unsaved > 0 && (
          <p className="hint" role="status">
            {unsaved} 項等網路就自動存
          </p>
        )}
        {adding && (
          <OpenedForm label="新增缺失">
            <PunchForm
              caseId={caseData.id}
              submitLabel="新增缺失"
              added={added}
              onCancel={() => setAdding(false)}
              onSubmit={async (input) => {
                const saved = await run(() => punchApi.createPunchItem(caseData.id, input))
                setAdded((count) => count + (saved ? 1 : 0))
                return saved
              }}
            />
          </OpenedForm>
        )}
        {dispatched && dispatchedGroup && (
          <ShareActions
            key={dispatched.token}
            reveal
            token={dispatched.token}
            place={dispatchPlace(dispatched)}
            title={dispatched.crewName || dispatchedGroup.tradeKey ? `傳給${dispatched.crewName || tradeWho(dispatchedGroup)}` : `傳${tradeWho(dispatchedGroup)}`}
            message={punchMessage(caseData.name, caseData.address, dispatchedGroup, dispatched.crewName)}
            previewLabel="預覽師傅畫面"
            onClose={() => setDispatched(null)}
          />
        )}
        {loaded && items.length === 0 && !adding && <EmptySketch title="還沒有缺失" rows={sampleRows} />}
        {items.length > 0 && (
          <PlanSpots caseId={caseData.id}>
            <PunchBoard caseId={caseData.id} items={items} rooms={rooms} tradeGroups={tradeGroups} run={run} error={error} onDispatch={handleDispatch} />
          </PlanSpots>
        )}
      </div>
      <section id={stepPanelId('accept')} className="stack" aria-label="業主驗收" hidden={shown !== 'accept'}>
        {!caseData.acceptedAt && acceptanceTodo?.token && waitedTooLong(acceptanceTodo.waitingDays) && (
          <ClientWaitReminder
            label="驗收簽名提醒"
            waiting={`${acceptanceTodo.fixedCount ? '缺失都改善完' : '驗收連結傳出'} ${acceptanceTodo.waitingDays} 天，業主還沒簽認驗收`}
            message={acceptanceReminderMessage(caseData, acceptanceTodo.fixedCount ?? 0, shareUrl(acceptanceTodo.token))}
            lastRemindedAt={acceptanceTodo.lastRemindedAt}
            remindCount={acceptanceTodo.remindCount}
            onRemind={() => void recordReminder()}
          />
        )}
        <SignedAcceptance caseData={caseData} onChanged={refresh} />
        {!caseData.acceptedAt && link && (
          <AcceptancePanel
            onChanged={onChanged}
            of={caseData}
            link={link}
            onLink={(next) => {
              setLink(next)
              refresh()
            }}
            onShared={() => void run(() => recordLinkSent(link.token))}
            onClose={() => setLink(null)}
          />
        )}
        {!caseData.acceptedAt && !link && (
          <button type="button" className="acceptance-steps__left" onClick={() => show('fix')}>
            缺失
            {toFix + reported > 0 ? <strong>{toFix + reported} 項還沒改好</strong> : <span className="muted">{items.length > 0 ? '✓ 都改善了' : '沒有記錄'}</span>}
          </button>
        )}
      </section>
      <div id={stepPanelId('handover')} hidden={shown !== 'handover'}>
        {children?.({ shown: shown === 'handover', leads: now === 'handover' })}
      </div>
      {shown === 'fix' && !adding && editable && (
        <ActionBar>
          {reported > 0 && (
            <Link className="button button--primary" to={`/cases/${caseData.id}/walk/recheck`}>
              複驗 {reported} 項
            </Link>
          )}
          <Link className={`button ${reported > 0 || toAcceptance ? 'button--secondary' : 'button--primary'}`} to={walkPath(caseData.id)}>
            <QuickIcon shape="camera" />
            逐間拍缺失
          </Link>
          {toAcceptance && (
            <button type="button" className="button button--primary" onClick={() => show('accept')}>
              下一步：業主驗收
            </button>
          )}
        </ActionBar>
      )}
      {shown === 'accept' && !caseData.acceptedAt && !link && (
        <ActionBar>
          <button type="button" className={`button acceptance-steps__send ${toFix + reported > 0 || waitingForClient ? 'button--secondary' : 'button--primary'}`} onClick={() => handleLink()}>
            驗收連結給業主
          </button>
        </ActionBar>
      )}
      {shown === 'accept' && now === 'handover' && (
        <ActionBar>
          <button type="button" className="button button--primary" onClick={() => show('handover')}>
            下一步：交屋點交
          </button>
        </ActionBar>
      )}
    </section>
  )
}

export default PunchTab
