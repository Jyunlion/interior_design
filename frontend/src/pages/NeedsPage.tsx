import { useEffect, useState } from 'react'
import { useParams, useSearchParams } from 'react-router'
import { api, errorMessage, needsApi } from '../api/client.ts'
import type { Case, CaseClientTodo, NeedInput, NeedList } from '../api/types.ts'
import ActionBar from '../components/ActionBar.tsx'
import ClientWaitReminder from '../components/ClientWaitReminder.tsx'
import ErrorText from '../components/ErrorText.tsx'
import NeedComposer from '../components/NeedComposer.tsx'
import NeedImport from '../components/NeedImport.tsx'
import NeedRow from '../components/NeedRow.tsx'
import { NeedConfirmations, NeedsStatus } from '../components/NeedsStatus.tsx'
import PageHeader from '../components/PageHeader.tsx'
import ShareActions from '../components/ShareActions.tsx'
import { waitedTooLong } from '../lib/clientReminders.ts'
import { useLinkOpens } from '../lib/linkOpens.ts'
import { groupBySpace, needsMessage, needsReminderMessage, spaceChoices } from '../lib/needs.ts'
import { needSuggestions } from '../lib/needSuggestions.ts'
import { shareUrl } from '../lib/share.ts'
import '../styles/needs.css'

function NeedsPage() {
  const caseId = Number(useParams().caseId)
  const from = useSearchParams()[0].get('from') === 'quotes' ? 'quotes' : 'proposals'
  const [list, setList] = useState<NeedList | null>(null)
  const [caseData, setCaseData] = useState<Case | null>(null)
  const [waiting, setWaiting] = useState<CaseClientTodo | null>(null)
  const [openId, setOpenId] = useState(0)
  const [sharing, setSharing] = useState(false)
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState('')
  const findOpen = useLinkOpens(caseId)
  const awaiting = list?.awaiting ?? false

  useEffect(() => {
    let active = true
    const fail = (failure: unknown) => active && setError(errorMessage(failure))
    needsApi
      .list(caseId)
      .then((found) => active && setList(found))
      .catch(fail)
    api
      .getCase(caseId)
      .then((found) => active && setCaseData(found))
      .catch(fail)
    return () => {
      active = false
    }
  }, [caseId])

  useEffect(() => {
    let active = true
    api
      .clientTodos(caseId)
      .then((todos) => active && setWaiting(todos.find((todo) => todo.kind === 'needs') ?? null))
      .catch(() => active && setWaiting(null))
    return () => {
      active = false
    }
  }, [caseId, awaiting])

  async function run(change: () => Promise<NeedList>): Promise<boolean> {
    try {
      setList(await change())
      setError('')
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    }
  }

  async function share() {
    if (await run(() => needsApi.share(caseId))) {
      setSharing(true)
    }
  }

  async function recordSent(token: string) {
    await api.recordShareLinkSent(token)
    return needsApi.list(caseId)
  }

  async function remind() {
    try {
      await needsApi.recordReminder(caseId)
      const todos = await api.clientTodos(caseId)
      setWaiting(todos.find((todo) => todo.kind === 'needs') ?? null)
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  const header = <PageHeader title="需求清單" backTo={`/cases/${caseId}?tab=${from}`} />
  if (!list) {
    return (
      <main className="page">
        {header}
        {error ? <ErrorText message={error} /> : <p className="muted">載入中…</p>}
      </main>
    )
  }

  const messageCase = caseData ?? { name: '', clientName: '' }
  const spaces = spaceChoices(list.needs.map((need) => need.space), list.rooms)
  const [latest] = list.confirmations
  const toReview = list.needs.filter((need) => need.needsReview).length
  const add = (needs: NeedInput[]) => run(() => needsApi.add(caseId, needs))

  return (
    <main className="page page--with-bar">
      {header}
      <p className="muted">{caseData?.name}</p>
      <ErrorText message={error} />
      {list.needs.length === 0 ? (
        <p className="empty">把業主說過的需求依空間記下來，傳給業主確認。之後做提案、圖面和報價時逐項核對，不會漏做。</p>
      ) : (
        <NeedsStatus list={list} opened={findOpen('needs', caseId)} />
      )}
      {toReview > 0 && (
        <div className="notice notice--warning notice--action">
          <span>業主補充或寫了備註，{toReview} 項還沒看過</span>
          <button type="button" className="button button--secondary button--small" onClick={() => void run(() => needsApi.markReviewed(caseId))}>
            都看過了
          </button>
        </div>
      )}
      {waiting?.token && waitedTooLong(waiting.waitingDays) && (
        <ClientWaitReminder
          label="需求清單提醒"
          waiting={`已等業主 ${waiting.waitingDays} 天，還沒確認需求清單`}
          message={needsReminderMessage(messageCase, shareUrl(waiting.token))}
          lastRemindedAt={waiting.lastRemindedAt}
          remindCount={waiting.remindCount}
          onRemind={() => void remind()}
        />
      )}
      {sharing && list.shareToken && (
        <ShareActions
          reveal
          token={list.shareToken}
          title={list.awaiting ? '傳給業主確認' : '需求清單連結'}
          message={needsMessage(messageCase, list.confirmations.length > 0)}
          onShared={() => void run(() => recordSent(list.shareToken))}
        />
      )}
      <NeedImport suggestions={needSuggestions(list)} onAdd={add} />
      {adding || list.awaiting || list.needs.length === 0 ? (
        <NeedComposer needs={list.needs} spaces={spaces} onAdd={add} />
      ) : (
        <button type="button" className="button button--secondary" onClick={() => setAdding(true)}>
          ＋ 加一項需求
        </button>
      )}
      {groupBySpace(list.needs).map((group) => (
        <section key={group.space} className="need-group" aria-label={group.space}>
          <h2>{group.space}</h2>
          <ul className="group">
            {group.lines.map((need) => (
              <NeedRow
                key={need.id}
                need={need}
                spaces={spaces}
                confirmed={latest?.lines.some(({ id }) => id === need.id) ?? false}
                open={openId === need.id}
                onToggle={() => setOpenId((current) => (current === need.id ? 0 : need.id))}
                onStatus={(input) => run(() => needsApi.setStatus(need.id, input))}
                onSave={(input) => run(() => needsApi.update(need.id, input))}
                onRemove={() => run(() => needsApi.remove(need.id))}
              />
            ))}
          </ul>
        </section>
      ))}
      <NeedConfirmations list={list} />
      {list.needs.length > 0 && (
        <ActionBar>
          <button type="button" className={`button ${list.awaiting ? 'button--primary' : 'button--secondary'}`} onClick={() => void share()}>
            {list.awaiting ? (list.sentAt ? '再傳一次給業主' : '傳給業主確認') : '開啟業主連結'}
          </button>
        </ActionBar>
      )}
    </main>
  )
}

export default NeedsPage
