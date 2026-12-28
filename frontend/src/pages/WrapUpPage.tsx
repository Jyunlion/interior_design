import { Suspense, useRef, useState } from 'react'
import { Link } from 'react-router'
import AppNav from '../components/AppNav.tsx'
import LoadRetryNotice from '../components/LoadRetryNotice.tsx'
import MoreRows from '../components/MoreRows.tsx'
import PageHeader from '../components/PageHeader.tsx'
import { QuickCaptureSheet } from '../components/quick/lazySheet.ts'
import AgreementActions from '../components/wrapUp/AgreementActions.tsx'
import AppointmentActions from '../components/wrapUp/AppointmentActions.tsx'
import ChangesActions from '../components/wrapUp/ChangesActions.tsx'
import CrewActions from '../components/wrapUp/CrewActions.tsx'
import DeliveryActions from '../components/wrapUp/DeliveryActions.tsx'
import DrawingsActions from '../components/wrapUp/DrawingsActions.tsx'
import FixActions from '../components/wrapUp/FixActions.tsx'
import FixesAwaited from '../components/wrapUp/FixesAwaited.tsx'
import LogActions from '../components/wrapUp/LogActions.tsx'
import LeaveActions from '../components/wrapUp/LeaveActions.tsx'
import PayNoticeActions, { NobodyNeedsNotice, type PayNoticeItem } from '../components/wrapUp/PayNoticeActions.tsx'
import TomorrowCard from '../components/wrapUp/TomorrowCard.tsx'
import WaiveDeliveries from '../components/wrapUp/WaiveDeliveries.tsx'
import WrapUpRow, { type RowTools } from '../components/wrapUp/WrapUpRow.tsx'
import { useBackLayer } from '../lib/backLayer.ts'
import { addDays } from '../lib/dateText.ts'
import { todayInTaipei } from '../lib/format.ts'
import type { QuickDraft } from '../lib/quickDrafts.ts'
import { useUnsavedDrafts } from '../lib/useUnsavedDrafts.ts'
import { useWrapUp } from '../lib/useWrapUp.ts'
import { fixesAwaited, needsNothing, stillOwed, tomorrowPlan, wrapUpConclusion, wrapUpItems, type WrapUpItem } from '../lib/wrapUp.ts'
import type { Settled } from '../lib/wrapUpLog.ts'
import { loadSkips, skip, unskip } from '../lib/wrapUpSkips.ts'
import '../styles/wrap-up.css'

const deliveriesShown = 2
const noticesShown = 3

type Done = { item: WrapUpItem; settled: Settled }

function withSettled(open: WrapUpItem[], done: Done[]): WrapUpItem[] {
  const listed = new Set(open.map(({ key }) => key))
  return [...open, ...done.filter(({ item }) => !listed.has(item.key)).map(({ item }) => item)]
}

function Lead({ left, finished, skipped }: { left: number; finished: number; skipped: WrapUpItem[] }) {
  const total = left + finished
  const conclusion = wrapUpConclusion(skipped)
  const settled = left === 0 && !skipped.some(stillOwed)
  return (
    <div className={`wrap-lead${settled ? ' wrap-lead--done' : ''}`}>
      <p role="status">{left > 0 ? `還有 ${left} 件沒收` : conclusion}</p>
      {finished > 0 && left > 0 && (
        <div className="tape__track wrap-lead__tape" role="img" aria-label={`收好 ${finished} 件，共 ${total} 件`}>
          <div className="tape__fill" style={{ width: `${(finished / total) * 100}%` }} />
          <div className="tape__ticks" />
        </div>
      )}
    </div>
  )
}

function SetAside({ title, items, onRestore }: { title: string; items: WrapUpItem[]; onRestore: (key: string) => void }) {
  return (
    items.length > 0 && (
      <details className="wrap-skipped">
        <summary>{title}</summary>
        <ul className="group">
          {items.map((item) => (
            <li key={item.key} className="wrap-row wrap-row--settled">
              <p>
                {item.title}
                <span className="muted">{item.detail}</span>
              </p>
              <button type="button" className="button button--quiet button--small" aria-label={`復原：${item.title}`} onClick={() => onRestore(item.key)}>
                復原
              </button>
            </li>
          ))}
        </ul>
      </details>
    )
  )
}

function WrapUpPage() {
  const [today] = useState(todayInTaipei)
  const loaded = useWrapUp(today)
  const drafts = useUnsavedDrafts()
  const [skips, setSkips] = useState(() => loadSkips(today))
  const [done, setDone] = useState<Done[]>([])
  const [draft, setDraft] = useState<QuickDraft | null>(null)
  const [allNotices, setAllNotices] = useState(false)
  const [allDeliveries, setAllDeliveries] = useState(false)
  const sheet = useBackLayer()
  const opener = useRef<HTMLElement | null>(null)

  if (!loaded.value) {
    return (
      <main className="page page--with-bar">
        <PageHeader title="今天收尾" backTo="/" />
        {loaded.phase === 'failed' ? <LoadRetryNotice text={`今天的事沒讀到，還不知道收好了沒。${loaded.error}`} onRetry={loaded.reload} /> : <p className="muted">載入中…</p>}
        <AppNav />
      </main>
    )
  }

  const sources = { ...loaded.value, drafts }
  const all = withSettled(wrapUpItems(sources, skips), done)
  const settledOf = (item: WrapUpItem) => done.find((other) => other.item.key === item.key)?.settled
  const putAside = all.filter((item) => skips.includes(item.key) && !settledOf(item))
  const waived = putAside.filter(needsNothing)
  const skipped = putAside.filter((item) => !needsNothing(item))
  const listed = all.filter((item) => !putAside.includes(item))
  const left = listed.filter((item) => !settledOf(item)).length
  const plan = tomorrowPlan(sources.reminders.appointments, sources.schedule, addDays(today, 1))

  function setAside(...keys: string[]) {
    keys.forEach((key) => skip(today, key))
    setSkips(loadSkips(today))
  }

  function settle(item: WrapUpItem, settled: Settled) {
    setDone((current) => [...current.filter((other) => other.item.key !== item.key), { item, settled }])
  }

  function restore(key: string) {
    unskip(today, key)
    setSkips(loadSkips(today))
  }

  function goOn(unfinished: QuickDraft) {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setDraft(unfinished)
    sheet.show()
  }

  function actionsOf(item: WrapUpItem, tools: RowTools) {
    switch (item.kind) {
      case 'visit':
        return (
          <div className="wrap-row__actions">
            <Link className="button button--secondary" to={item.to} aria-label={`看到場清單：${item.detail}`}>
              看到場清單
            </Link>
          </div>
        )
      case 'drawings':
        return <DrawingsActions missing={item.missing} tools={tools} />
      case 'changes':
        return <ChangesActions change={item.change} today={today} tools={tools} />
      case 'fix':
        return <FixActions fix={item.fix} tools={tools} />
      case 'crew':
        return <CrewActions crew={item.crew} today={today} tools={tools} />
      case 'appointment':
        return <AppointmentActions appointment={item.appointment} today={today} tools={tools} />
      case 'agreement':
        return <AgreementActions agreement={item.agreement} needsLine={item.needsLine} needsDates={item.needsDates} today={today} tools={tools} />
      case 'log':
        return <LogActions site={item.site} skipKey={item.key} tools={tools} />
      case 'leave':
        return <LeaveActions caseId={item.caseId} caseName={item.caseName} tools={tools} />
      case 'delivery':
        return <DeliveryActions delivery={item.delivery} tools={tools} />
      case 'payNotice':
        return <PayNoticeActions notice={item.notice} tools={tools} />
      case 'draft':
        return (
          <div className="wrap-row__actions">
            <button type="button" className="button button--secondary" aria-label={`繼續寫：${item.title}`} onClick={() => goOn(item.draft)}>
              繼續寫
            </button>
          </div>
        )
    }
  }

  const deliveries = listed.filter(({ kind }) => kind === 'delivery')
  const folded = deliveries.length > deliveriesShown + 1 ? deliveries.slice(deliveriesShown) : []
  const payNotices = listed.filter((item): item is PayNoticeItem => item.kind === 'payNotice')
  const foldedNotices = payNotices.length > noticesShown + 1 ? payNotices.slice(noticesShown) : []
  const groups = [
    { title: '明天會用到，先收', items: listed.filter(({ forTomorrow }) => forTomorrow) },
    { title: '離開工地前', items: listed.filter(({ kind }) => kind === 'leave') },
    { title: '付了款，還沒通知', items: allNotices ? payNotices : payNotices.filter((item) => !foldedNotices.includes(item)) },
    { title: '今天留個紀錄', items: listed.filter((item) => !item.forTomorrow && item.kind !== 'payNotice' && item.kind !== 'leave' && (allDeliveries || !folded.includes(item))) },
  ].filter(({ items }) => items.length > 0)
  const tomorrow = <TomorrowCard plan={plan} ahead={sources.ahead} today={today} />

  return (
    <main className="page page--with-bar wrap-up">
      <PageHeader title="今天收尾" backTo="/" />
      <Lead left={left} finished={listed.length - left + waived.length} skipped={skipped} />
      {left === 0 && tomorrow}
      {groups.map(({ title, items }) => (
        <section key={title} className="wrap-group" aria-label={title}>
          <h2>{title}</h2>
          <ul className="group">
            {items.map((item) => (
              <WrapUpRow
                key={item.key}
                item={item}
                settled={settledOf(item)}
                onSettled={(settled) => settle(item, settled)}
                onUndone={() => {
                  setDone((current) => current.filter((other) => other.item.key !== item.key))
                  setSkips(loadSkips(today))
                  loaded.reload()
                }}
                onSkip={() => setAside(item.key)}
              >
                {(tools) => actionsOf(item, tools)}
              </WrapUpRow>
            ))}
            {items.some(({ kind }) => kind === 'payNotice') && <MoreRows hidden={foldedNotices.length} open={allNotices} onToggle={() => setAllNotices(!allNotices)} unit="位還沒通知" />}
            {items.some(({ kind }) => kind === 'payNotice') && <NobodyNeedsNotice items={payNotices.filter((item) => !settledOf(item))} onSettled={settle} />}
            {items.some(({ kind }) => kind === 'delivery') && <MoreRows hidden={folded.length} open={allDeliveries} onToggle={() => setAllDeliveries(!allDeliveries)} unit="筆到貨沒記支出" />}
            {items.some(({ kind }) => kind === 'delivery') && <WaiveDeliveries items={deliveries.filter((item) => !settledOf(item))} onWaive={(keys) => setAside(...keys)} />}
          </ul>
        </section>
      ))}
      <FixesAwaited fixes={fixesAwaited(sources.wrapUp)} today={today} />
      <SetAside title={`不用記支出的 ${waived.length} 件`} items={waived} onRestore={restore} />
      <SetAside title={`今天略過的 ${skipped.length} 件`} items={skipped} onRestore={restore} />
      {left > 0 && tomorrow}
      {sheet.open && draft && (
        <Suspense fallback={<div className="sheet-backdrop" />}>
          <QuickCaptureSheet opener={opener} start={draft} onClose={sheet.close} onLeave={sheet.hide} />
        </Suspense>
      )}
      <AppNav />
    </main>
  )
}

export default WrapUpPage
