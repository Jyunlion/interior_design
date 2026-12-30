import { type ReactNode, type RefObject, useEffect, useEffectEvent, useRef, useState } from 'react'
import { useParams, useSearchParams } from 'react-router'
import { api } from '../api/client.ts'
import type { Case, CaseClientTodo, LinkState, ListAsk, ListConfirmation } from '../api/types.ts'
import { askedLines, editedSinceSent, groupBySpace, waitsForChange, type ListWording, sendLabel, type SharedListState } from '../lib/clientList.ts'
import { openListMessage } from '../lib/openListMessage.ts'
import type { OpenRow } from '../lib/openRows.ts'
import type { SheetGap } from '../lib/sheetSummaries.ts'
import { crewNewsMessage, crewNewsTitle } from '../lib/crewChanges.ts'
import { revealField, revealPanel } from '../lib/reveal.ts'
import { shareUrl } from '../lib/share.ts'
import { mostUrgentFirst, type SheetNotice } from '../lib/sheetNotices.ts'
import type { SharedSpecs, Spec } from '../lib/sharedSpecs.ts'
import { useGuardedClose, useGuardedSend } from '../lib/unsavedEdits.ts'
import { type RowEditors, useRowEditors } from '../lib/useRowEditors.ts'
import { useSheetPlan } from '../lib/useSheetPlan.ts'
import { ClientListConfirmations, ClientListStatus } from './ClientListStatus.tsx'
import DocumentQuestions from './case/DocumentQuestions.tsx'
import { crewNotices } from './crewNotices.tsx'
import ErrorText from './ErrorText.tsx'
import { askedNotice, changesNotice, gapNotices, needsClientReminder, reminderNotice, reviewNotice } from './listNotices.tsx'
import LoadedPart from './LoadedPart.tsx'
import OpenedForm from './OpenedForm.tsx'
import DesignIcon from './DesignIcon.tsx'
import PageHeader from './PageHeader.tsx'
import ShareActions from './ShareActions.tsx'
import SharedSpecsCard from './sheet/SharedSpecsCard.tsx'
import SheetActionItem from './sheet/SheetActionItem.tsx'
import SheetActions from './sheet/SheetActions.tsx'
import SheetBar from './sheet/SheetBar.tsx'
import SheetNotices from './sheet/SheetNotices.tsx'
import SpaceSection from './sheet/SpaceSection.tsx'
import type { ListCrews } from './useListCrews.ts'
import '../styles/needs.css'
import { casePageApi } from '../api/casePage.ts'
import { errorMessage } from '../api/request.ts'
import type { MessageCase } from '../lib/myWords.ts'
import type { ListKind } from '../lib/casePlaces.ts'
import { useLinkOpens } from '../lib/useLinkOpens.ts'
import { recordLinkSent } from '../lib/sentLinks.ts'

const drawnKinds: Partial<Record<ListKind, 'outlet' | 'cabinet'>> = { outlets: 'outlet', cabinets: 'cabinet' }

type Item = { id: number; space: string; needsReview: boolean }

export type RunChange<S> = (change: () => Promise<S>) => Promise<boolean>

type RowControls = { rows: RowEditors; confirmed: boolean; shared: Spec[] }

type ListCalls<S> = { list: (caseId: number) => Promise<S>; share: (caseId: number) => Promise<S>; markReviewed: (caseId: number) => Promise<S>; recordReminder: (caseId: number) => Promise<S> }

type Props<S, I, L> = {
  kind: ListKind
  name: string
  backTo: (caseId: number) => string
  calls: ListCalls<S>
  itemsOf: (list: S) => I[]
  summary: (items: I[]) => ReactNode
  gaps: (items: I[]) => SheetGap[]
  countOf: (items: I[]) => string
  shared?: (items: I[]) => SharedSpecs
  changesSince: (confirmed: L[], items: I[]) => string[]
  wording: Pick<ListWording<L>, 'title' | 'noteOf'>
  openRows?: (items: I[]) => OpenRow[]
  message: (caseData: MessageCase, again: boolean) => string
  reminder: (caseData: MessageCase, link: string) => string
  imports: (list: S, run: RunChange<S>) => ReactNode
  composer: (list: S, run: RunChange<S>) => ReactNode
  addLabel: string
  editedHint?: string
  row: (item: I, list: S, controls: RowControls, run: RunChange<S>) => ReactNode
  version: (lines: L[]) => ReactNode
  onListed?: (list: S) => void
  beforeSend?: (list: S, run: RunChange<S>, send: () => void) => ReactNode
  crew?: { news: ListCrews; redo: string; held: boolean }
  quote?: (list: S) => ReactNode
  spaceNote?: (space: string, list: S) => ReactNode
  footnote?: (list: S) => ReactNode
  extraNotices?: (list: S, run: RunChange<S>) => SheetNotice[]
}

function ClientListPage<L extends { id: number; addedByClient: boolean }, I extends Item, S extends SharedListState & { confirmations: ListConfirmation<L>[]; sentLines?: L[]; ask?: ListAsk<L> }>(props: Props<S, I, L>) {
  const { kind, name, calls } = props
  const caseId = Number(useParams().caseId)
  const [list, setList] = useState<S | null>(null)
  const [caseData, setCaseData] = useState<Case | null>(null)
  const [waiting, setWaiting] = useState<CaseClientTodo | null>(null)
  const [linkedId] = useState(Number(useSearchParams()[0].get('item')) || 0)
  const rows = useRowEditors(linkedId)
  const linkedItem = useRef(linkedId)
  const [sharing, setSharing] = useState(false)
  const [asking, setAsking] = useState(false)
  const [adding, setAdding] = useState<'start' | 'tap' | null>(null)
  const composer = useRef<HTMLDivElement>(null)
  const stopAdding = useGuardedClose(composer, () => setAdding(null))
  const [error, setError] = useState('')
  const findOpen = useLinkOpens(caseId)
  const awaiting = list?.awaiting ?? false
  const unsent = list?.unsent ?? false

  const listed = useEffectEvent((found: S) => props.onListed?.(found))

  useEffect(() => {
    if (list) {
      listed(list)
    }
  }, [list])

  const startsAdding = useEffectEvent((found: S) => props.itemsOf(found).length === 0)

  useEffect(() => {
    let active = true
    const fail = (failure: unknown) => active && setError(errorMessage(failure))
    calls
      .list(caseId)
      .then((found) => {
        if (active) {
          setList(found)
          setAdding(startsAdding(found) ? 'start' : null)
        }
      })
      .catch(fail)
    casePageApi
      .getCase(caseId)
      .then((found) => active && setCaseData(found))
      .catch(fail)
    return () => {
      active = false
    }
  }, [calls, caseId])

  useEffect(() => {
    let active = true
    api
      .clientTodos(caseId)
      .then((todos) => active && setWaiting(todos.find((todo) => todo.kind === kind) ?? null))
      .catch(() => active && setWaiting(null))
    return () => {
      active = false
    }
  }, [caseId, kind, awaiting, unsent])

  useEffect(() => {
    if (list && linkedItem.current) {
      revealPanel(document.getElementById(`item-${linkedItem.current}`))
      linkedItem.current = 0
    }
  }, [list])

  async function run(change: () => Promise<S>): Promise<boolean> {
    try {
      setList(await change())
      setError('')
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    }
  }

  async function openLink() {
    setAsking(false)
    if (await run(() => calls.share(caseId))) {
      setSharing(true)
    }
  }

  const question = list?.awaiting ? props.beforeSend?.(list, run, () => void openLink()) : null
  const share = useGuardedSend(() => (question ? setAsking(true) : void openLink()))
  const showNewVersion = useGuardedSend((token: string) => run(() => recordSent(token)))

  async function recordSent(token: string) {
    await recordLinkSent(token)
    return calls.list(caseId)
  }

  async function remind() {
    try {
      await calls.recordReminder(caseId)
      const todos = await api.clientTodos(caseId)
      setWaiting(todos.find((todo) => todo.kind === kind) ?? null)
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  async function finish() {
    if (rows.anyOpen && !(await rows.finish())) {
      return
    }
    if (adding) {
      stopAdding()
    }
  }

  const header = <PageHeader title={name} icon={<DesignIcon shape={props.kind} />} backTo={props.backTo(caseId)} />
  if (!list) {
    return (
      <main className="page">
        {header}
        {error ? <ErrorText message={error} /> : <p className="muted">載入中…</p>}
      </main>
    )
  }

  const items = props.itemsOf(list)
  const decided = { open: props.openRows?.(items).length ?? 0, total: items.length }
  const any = items.length > 0
  const sends = list.awaiting && (any || editedSinceSent(list))
  const filling = Boolean(adding) || rows.anyOpen
  const mainSend = !needsClientReminder(waiting) || waitsForChange(list) || editedSinceSent(list)
  return (
    <SheetActions>
      <main className="page page--with-bar page--wide desk">
        {header}
        <p className="sheet-case">{caseData?.name}</p>
        <ErrorText message={error} reveal />
        <ListBody
          {...props}
          caseId={caseId}
          list={list}
          messageCase={caseData ?? { name: '', clientName: '' }}
          waiting={waiting}
          opened={findOpen(kind, caseId)}
          sharing={sharing}
          adding={adding}
          composerArea={composer}
          rows={rows}
          run={run}
          onSent={() => void run(() => recordSent(list.shareToken))}
          onShowNew={() => showNewVersion(list.shareToken)}
          onReviewed={() => void run(() => calls.markReviewed(caseId))}
          onRemind={() => void remind()}
          question={asking && question}
        />
        {any && !sends && <SheetActionItem label={sendLabel(list, decided)} order={1} onSelect={() => share()} />}
        <SheetBar name={name}>
          {(any || !adding) && (
            <button type="button" className={`button ${sends || filling ? 'button--secondary' : 'button--primary'}`} onClick={() => (filling ? void finish() : setAdding('tap'))}>
              {filling ? '完成' : `＋ ${props.addLabel}`}
            </button>
          )}
          {sends && (
            <button type="button" className={`button sheet-send ${mainSend ? 'button--primary' : 'button--secondary'}`} onClick={() => share()}>
              {sendLabel(list, decided)}
            </button>
          )}
        </SheetBar>
      </main>
    </SheetActions>
  )
}

type BodyProps<S, I, L> = Props<S, I, L> & {
  caseId: number
  list: S
  messageCase: MessageCase
  waiting: CaseClientTodo | null
  opened?: LinkState
  sharing: boolean
  adding: 'start' | 'tap' | null
  composerArea: RefObject<HTMLDivElement | null>
  rows: RowEditors
  run: RunChange<S>
  onSent: () => void
  onShowNew: () => void
  onReviewed: () => void
  onRemind: () => void
  question: ReactNode
}

function ListBody<L extends { id: number; addedByClient: boolean }, I extends Item, S extends SharedListState & { confirmations: ListConfirmation<L>[]; sentLines?: L[]; ask?: ListAsk<L> }>(props: BodyProps<S, I, L>) {
  const { name, list, messageCase, waiting, rows, run } = props
  const items = props.itemsOf(list)
  const [latest] = list.confirmations
  const open = props.openRows?.(items) ?? []
  const decided = { open: open.length, total: items.length }
  const edited = editedSinceSent(list)
  const again = edited || list.confirmations.length > 0
  const clientSees = edited ? list.sentLines : latest?.lines
  const shared = props.shared?.(items)
  const toReview = items.filter((item) => item.needsReview)
  const changes = list.awaiting && clientSees ? props.changesSince(clientSees, items) : []
  const crewNews = props.crew?.news.news
  const plan = useSheetPlan()
  const drawn = drawnKinds[props.kind]
  const overdue = needsClientReminder(waiting) && !edited
  const goToRow = (id: number) => revealPanel(document.getElementById(`item-${id}`))
  function openRow(id: number, part?: string) {
    if (!rows.isOpen(id)) {
      rows.open(id)
    }
    const field = part && document.querySelector<HTMLElement>(`#item-${id} [data-part="${part}"]`)
    if (field) {
      revealField(field)
    } else {
      goToRow(id)
    }
  }

  const notices: SheetNotice[] = [
    ...(props.crew ? crewNotices({ ...props.crew, caseId: props.caseId, sending: props.sharing }) : []),
    ...(list.ask && !list.ask.answered ? [askedNotice(list.ask, askedLines(list.ask, props.wording))] : []),
    ...(toReview.length > 0 && !waitsForChange(list) ? [reviewNotice(toReview.length, () => goToRow(toReview[0].id), props.onReviewed)] : []),
    ...(changes.length > 0 && !overdue ? [changesNotice(list, changes, props.editedHint)] : []),
    ...(overdue ? [reminderNotice({ waiting, name, changes, message: props.reminder(messageCase, shareUrl(waiting.token ?? '')), sending: props.sharing || Boolean(crewNews), onRemind: props.onRemind })] : []),
    ...gapNotices(props.gaps(items), openRow),
    ...(props.extraNotices?.(list, run) ?? []),
  ]
  const stack = <SheetNotices notices={mostUrgentFirst(notices)}>{props.quote?.(list)}</SheetNotices>

  return (
    <>
      <div className="desk__side">
        {items.length === 0 && !edited ? (
          stack
        ) : (
          <ClientListStatus list={list} decided={decided} summary={props.summary(items)} opened={props.opened}>
            {stack}
          </ClientListStatus>
        )}
        <DocumentQuestions caseId={props.caseId} clientName={messageCase.clientName} kind={props.kind} />
        {crewNews && <ShareActions reveal token={crewNews.token} title={crewNewsTitle(crewNews)} previewLabel="預覽師傅畫面" message={crewNewsMessage(crewNews, shareUrl(crewNews.token))} />}
        <ErrorText message={props.crew?.news.error ?? ''} />
        {props.sharing && list.shareToken && (
          <ShareActions
            reveal
            token={list.shareToken}
            title={list.awaiting && !edited ? sendLabel({ ...list, sentAt: null }, decided) : edited ? '把修改傳給業主' : `${name}連結`}
            message={open.length > 0 ? openListMessage(messageCase, name, open, items.length, again) : props.message(messageCase, again)}
            previewLabel={list.unsent ? '預覽這一版' : undefined}
            onShared={props.onSent}
            after={
              edited && (
                <button type="button" className="button button--quiet button--small" onClick={props.onShowNew}>
                  不傳訊息，直接給業主看新版
                </button>
              )
            }
          />
        )}
        {drawn && plan && plan !== 'loading' && <LoadedPart part={plan} with={{ caseId: props.caseId, kind: drawn, rows, onOpen: (id: number) => openRow(id) }} />}
        {props.imports(list, run)}
      </div>
      <div className="desk__main">
        <div ref={props.composerArea} className="sheet-composer">
          {props.adding === 'start' && props.composer(list, run)}
          {props.adding === 'tap' && <OpenedForm label={props.addLabel}>{props.composer(list, run)}</OpenedForm>}
        </div>
        {shared && <SharedSpecsCard name="共用規格" shared={shared} />}
        {groupBySpace(items).map((group) => (
          <SpaceSection key={group.space} space={group.space} count={props.countOf(group.lines)} note={props.spaceNote?.(group.space, list)}>
            {group.lines.map((item) =>
              props.row(
                item,
                list,
                { rows, confirmed: latest?.lines.some(({ id }) => id === item.id) ?? false, shared: shared?.specs ?? [] },
                run,
              ),
            )}
          </SpaceSection>
        ))}
        {props.footnote?.(list)}
        <ClientListConfirmations confirmations={list.confirmations} version={props.version} />
        {props.question}
      </div>
    </>
  )
}

export default ClientListPage
