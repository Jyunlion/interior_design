import { type ReactNode, useEffect, useEffectEvent, useRef, useState } from 'react'
import { useParams, useSearchParams } from 'react-router'
import { api, errorMessage } from '../api/client.ts'
import type { Case, CaseClientTodo, LinkOpen, ListAsk, ListConfirmation } from '../api/types.ts'
import { askedLines, editedSinceSent, groupBySpace, waitsForChange, type ListKind, type ListWording, sendLabel, type SharedListState } from '../lib/clientList.ts'
import type { MessageCase } from '../lib/clientMessages.ts'
import { waitedTooLong } from '../lib/clientReminders.ts'
import { useLinkOpens } from '../lib/linkOpens.ts'
import { revealPanel } from '../lib/reveal.ts'
import { shareUrl } from '../lib/share.ts'
import { useGuardedSend } from '../lib/unsavedEdits.ts'
import { type RowEditors, useRowEditors } from '../lib/useRowEditors.ts'
import ActionBar from './ActionBar.tsx'
import { ClientListConfirmations, ClientListStatus } from './ClientListStatus.tsx'
import ClientWaitReminder from './ClientWaitReminder.tsx'
import ErrorText from './ErrorText.tsx'
import PageHeader from './PageHeader.tsx'
import ShareActions from './ShareActions.tsx'
import '../styles/needs.css'

type Item = { id: number; space: string; needsReview: boolean }

export type RunChange<S> = (change: () => Promise<S>) => Promise<boolean>

type RowControls = { rows: RowEditors; confirmed: boolean }

type ListCalls<S> = { list: (caseId: number) => Promise<S>; share: (caseId: number) => Promise<S>; markReviewed: (caseId: number) => Promise<S>; recordReminder: (caseId: number) => Promise<S> }

type Props<S, I, L> = {
  kind: ListKind
  name: string
  backTo: (caseId: number) => string
  calls: ListCalls<S>
  empty: string
  itemsOf: (list: S) => I[]
  summary: (items: I[]) => string
  changesSince: (confirmed: L[], items: I[]) => string[]
  wording: Pick<ListWording<L>, 'title' | 'noteOf'>
  message: (caseData: MessageCase, again: boolean) => string
  reminder: (caseData: MessageCase, link: string) => string
  imports: (list: S, run: RunChange<S>) => ReactNode
  composer: (list: S, run: RunChange<S>) => ReactNode
  addLabel: string
  foldsComposer?: boolean
  editedHint?: string
  row: (item: I, list: S, controls: RowControls, run: RunChange<S>) => ReactNode
  version: (lines: L[]) => ReactNode
  onListed?: (list: S) => void
  beforeSend?: (list: S, run: RunChange<S>, send: () => void) => ReactNode
  notice?: ReactNode
  extraAction?: ReactNode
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
  const [adding, setAdding] = useState(false)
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

  const startsAdding = useEffectEvent((found: S) => props.itemsOf(found).length === 0 || (found.awaiting && !props.foldsComposer))

  useEffect(() => {
    let active = true
    const fail = (failure: unknown) => active && setError(errorMessage(failure))
    calls
      .list(caseId)
      .then((found) => {
        if (active) {
          setList(found)
          setAdding(startsAdding(found))
        }
      })
      .catch(fail)
    api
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
    await api.recordShareLinkSent(token)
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

  const header = <PageHeader title={name} backTo={props.backTo(caseId)} />
  if (!list) {
    return (
      <main className="page">
        {header}
        {error ? <ErrorText message={error} /> : <p className="muted">載入中…</p>}
      </main>
    )
  }

  return (
    <main className="page page--with-bar">
      {header}
      <p className="muted">{caseData?.name}</p>
      <ErrorText message={error} />
      <ListBody
        {...props}
        list={list}
        messageCase={caseData ?? { name: '', clientName: '' }}
        waiting={waiting}
        opened={findOpen(kind, caseId)}
        sharing={sharing}
        adding={adding}
        rows={rows}
        run={run}
        onAdding={() => setAdding(true)}
        onSent={() => void run(() => recordSent(list.shareToken))}
        onShowNew={() => showNewVersion(list.shareToken)}
        onReviewed={() => void run(() => calls.markReviewed(caseId))}
        onRemind={() => void remind()}
      />
      {asking && question}
      {(props.itemsOf(list).length > 0 || editedSinceSent(list)) && (
        <ActionBar>
          <button type="button" className={`button ${list.awaiting ? 'button--primary' : 'button--secondary'}`} onClick={() => share()}>
            {sendLabel(list)}
          </button>
          {props.extraAction}
        </ActionBar>
      )}
    </main>
  )
}

type BodyProps<S, I, L> = Props<S, I, L> & {
  list: S
  messageCase: MessageCase
  waiting: CaseClientTodo | null
  opened?: LinkOpen
  sharing: boolean
  adding: boolean
  rows: RowEditors
  run: RunChange<S>
  onAdding: () => void
  onSent: () => void
  onShowNew: () => void
  onReviewed: () => void
  onRemind: () => void
}

function ListBody<L extends { id: number; addedByClient: boolean }, I extends Item, S extends SharedListState & { confirmations: ListConfirmation<L>[]; sentLines?: L[]; ask?: ListAsk<L> }>(props: BodyProps<S, I, L>) {
  const { name, list, messageCase, waiting, rows, run } = props
  const items = props.itemsOf(list)
  const [latest] = list.confirmations
  const edited = editedSinceSent(list)
  const clientSees = edited ? list.sentLines : latest?.lines
  const toReview = items.filter((item) => item.needsReview).length
  return (
    <>
      {items.length === 0 && !edited ? (
        <p className="empty">{props.empty}</p>
      ) : (
        <ClientListStatus list={list} asked={list.ask && askedLines(list.ask, props.wording)} summary={props.summary(items)} changes={list.awaiting && clientSees ? props.changesSince(clientSees, items) : []} editedHint={props.editedHint} opened={props.opened} />
      )}
      {props.notice}
      {toReview > 0 && !waitsForChange(list) && (
        <div className="notice notice--warning notice--action">
          <span>業主補充或寫了備註，{toReview} 項還沒看過</span>
          <button type="button" className="button button--secondary button--small" onClick={props.onReviewed}>
            都看過了
          </button>
        </div>
      )}
      {waiting?.token && !waiting.edited && waitedTooLong(waiting.waitingDays) && (
        <ClientWaitReminder
          label={`${name}提醒`}
          waiting={`已等業主 ${waiting.waitingDays} 天，還沒確認${name}`}
          message={props.reminder(messageCase, shareUrl(waiting.token))}
          lastRemindedAt={waiting.lastRemindedAt}
          remindCount={waiting.remindCount}
          onRemind={props.onRemind}
        />
      )}
      {props.sharing && list.shareToken && (
        <ShareActions
          reveal
          token={list.shareToken}
          title={edited ? '把修改傳給業主' : list.awaiting ? '傳給業主確認' : `${name}連結`}
          message={props.message(messageCase, edited || list.confirmations.length > 0)}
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
      {props.imports(list, run)}
      {props.adding ? (
        props.composer(list, run)
      ) : (
        <button type="button" className="button button--secondary" onClick={props.onAdding}>
          ＋ {props.addLabel}
        </button>
      )}
      {groupBySpace(items).map((group) => (
        <section key={group.space} className="need-group" aria-label={group.space}>
          <h2>{group.space}</h2>
          <ul className="group">
            {group.lines.map((item) =>
              props.row(
                item,
                list,
                { rows, confirmed: latest?.lines.some(({ id }) => id === item.id) ?? false },
                run,
              ),
            )}
          </ul>
        </section>
      ))}
      <ClientListConfirmations confirmations={list.confirmations} version={props.version} />
    </>
  )
}

export default ClientListPage
