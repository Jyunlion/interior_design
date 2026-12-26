import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { type StandInPlace, standInApi } from '../api/standIn.ts'
import type { StandIn, StandInCandidate, StandInChoiceInput } from '../api/types.ts'
import AppNav from '../components/AppNav.tsx'
import ErrorText from '../components/ErrorText.tsx'
import LoadRetryNotice from '../components/LoadRetryNotice.tsx'
import NewCrewContact from '../components/NewCrewContact.tsx'
import PageHeader from '../components/PageHeader.tsx'
import CandidateRow from '../components/standIn/CandidateRow.tsx'
import FoundPanel from '../components/standIn/FoundPanel.tsx'
import RestPanel from '../components/standIn/RestPanel.tsx'
import { todayInTaipei } from '../lib/format.ts'
import { canCome, candidateAnchor, newestAnswer, notNeededText, standInGroups, stillNeeded, toAskFirst, pickedDates } from '../lib/standIn.ts'
import { calledCrews, rememberCall } from '../lib/standInCalls.ts'
import { standInPath } from '../lib/standInPath.ts'
import { useLoaded } from '../lib/useLoaded.ts'
import { useSingleRun } from '../lib/useSingleRun.ts'
import '../styles/stand-in.css'
import { casesApi } from '../api/cases.ts'
import { errorMessage } from '../api/request.ts'
import { formatDayRange } from '../lib/dateText.ts'
import { schedulePath } from '../lib/casePlaces.ts'

async function withQuestions(place: StandInPlace, standIn: StandIn): Promise<StandIn> {
  const unasked = stillNeeded(standIn, todayInTaipei()) ? toAskFirst(standIn.candidates) : []
  return unasked.length > 0 ? standInApi.ask(place, unasked).catch(() => standIn) : standIn
}

async function openStandIn(place: StandInPlace): Promise<StandIn> {
  const standIn = await standInApi.open(place)
  const until = newestAnswer(standIn.candidates)
  if (until) {
    standInApi.seen(place, until).catch(() => undefined)
  }
  return standIn.found && !standIn.visit.reschedule ? standIn : withQuestions(place, standIn)
}

function shownPlace(chosen: StandInPlace, standIn: StandIn | null | undefined): StandInPlace {
  const rest = standIn?.rest
  const allThatIsLeft = !rest || (!rest.covers && rest.startsOn === standIn.days?.[0])
  return chosen.from || allThatIsLeft ? chosen : { ...chosen, from: rest.startsOn, to: rest.endsOn }
}

function StandInPage() {
  const visitId = Number(useParams().visitId)
  const [chosenDays, setChosenDays] = useState<StandInPlace>({ visitId, from: '', to: '' })
  const chosen = chosenDays.visitId === visitId ? chosenDays : { visitId, from: '', to: '' }
  const loaded = useLoaded(`stand-in:${visitId}`, () => openStandIn(chosen))
  const { value, reload } = loaded
  const place = shownPlace(chosen, value)
  const visit = value?.visit
  const who = visit?.crewName ? '找別人來做' : '找師傅來做'

  useEffect(() => {
    const comeBack = () => document.visibilityState === 'visible' && reload()
    document.addEventListener('visibilitychange', comeBack)
    return () => document.removeEventListener('visibilitychange', comeBack)
  }, [reload])

  return (
    <main className="page page--with-bar">
      <PageHeader title={value ? who : '找別人來做'} backTo={visit ? schedulePath(visit.caseId, visit.id) : '/schedule'} />
      {value && <StandInBody key={visitId} standIn={value} place={place} onPlace={setChosenDays} onLoaded={loaded.set} onReload={reload} />}
      {!value && (loaded.phase === 'failed' ? <LoadRetryNotice text={`可以找的師傅沒載入。${loaded.error}`} onRetry={reload} /> : <p className="muted">載入中…</p>)}
      <AppNav />
    </main>
  )
}

type BodyProps = { standIn: StandIn; place: StandInPlace; onPlace: (place: StandInPlace) => void; onLoaded: (standIn: StandIn) => void; onReload: () => void }

function StandInBody({ standIn, place, onPlace, onLoaded, onReload }: BodyProps) {
  const { visit, found, candidates, district } = standIn
  const navigate = useNavigate()
  const [searchingAgain, setSearchingAgain] = useState(false)
  const [error, setError] = useState('')
  const { busy, run } = useSingleRun()
  const showsFound = found && !searchingAgain && !visit.reschedule
  const needed = stillNeeded(standIn, todayInTaipei())
  const groups = standInGroups(candidates)
  const next = groups.can[0] ?? groups.waiting.find(({ ask }) => ask?.shareToken && !ask.sentAt)
  const [calls, setCalls] = useState(() => calledCrews(visit.id))
  const [calledBefore] = useState(() => calls.at(-1))
  const { startsOn, endsOn } = showsFound ? visit : pickedDates(standIn)
  const inCall = (listed: StandInCandidate[]) => listed.some(({ contactId }) => contactId === calledBefore)

  useEffect(() => {
    if (calledBefore !== undefined) {
      document.getElementById(candidateAnchor(calledBefore))?.scrollIntoView?.({ block: 'center' })
    }
  }, [calledBefore])

  const act = (action: () => Promise<StandIn>) =>
    run(async () => {
      setError('')
      try {
        const latest = await action()
        if (latest.visit.id === visit.id) {
          onLoaded(latest)
        } else {
          void navigate(standInPath(latest.visit.id), { replace: true })
        }
      } catch (failure) {
        setError(errorMessage(failure))
      }
    })

  async function asked({ ask }: StandInCandidate) {
    if (ask) {
      await casesApi.recordShareLinkSent(ask.shareToken).catch(() => undefined)
      onReload()
    }
  }

  const choose = (choice: StandInChoiceInput) =>
    void act(async () => {
      const chosen = await standInApi.choose(place, choice)
      setSearchingAgain(false)
      window.scrollTo({ top: 0 })
      return chosen
    })

  const rows = (listed: StandInCandidate[]) => (
    <ul className="group">
      {listed.map((candidate) => (
        <CandidateRow
          key={candidate.contactId}
          candidate={candidate}
          standIn={{ visit: { ...visit, startsOn, endsOn }, district }}
          next={candidate === next}
          busy={busy}
          called={calls.includes(candidate.contactId)}
          onCalled={({ contactId }) => setCalls(rememberCall(visit.id, contactId))}
          onPhoneAnswer={({ contactId }, answer) => void act(() => standInApi.phone(place, { contactId, answer }))}
          onAsked={(chosen) => void asked(chosen)}
          onPrepare={({ contactId }) => void act(() => standInApi.ask(place, [contactId]))}
          onChoose={({ contactId, ask }) => choose(ask && canCome(ask) ? { askId: ask.id, contactId: 0 } : { askId: 0, contactId })}
        />
      ))}
    </ul>
  )

  return (
    <>
      <p className="stand-in-visit">
        <strong>
          {visit.trade} {formatDayRange(startsOn, endsOn)}
        </strong>
        <span className="muted">
          {visit.caseName}
          {!showsFound && visit.crewName && `・原本是${visit.crewName}`}
        </span>
      </p>
      <ErrorText message={error} reveal />
      {showsFound && (
        <>
          <FoundPanel standIn={standIn} found={found} busy={busy} onTold={(input) => void act(() => standInApi.told(place, input))} onSwitch={(ask) => choose({ askId: ask.id, contactId: 0 })}
            onUndo={() =>
              void act(async () => {
                const undone = await standInApi.undo(place)
                return undone.visit.id === visit.id ? withQuestions(place, undone) : undone
              })
            } onChanged={onReload} />
          {needed && (
            <button
              type="button"
              className="button button--quiet"
              disabled={busy}
              onClick={() =>
                void act(async () => {
                  const again = await withQuestions(place, standIn)
                  setSearchingAgain(true)
                  return again
                })
              }
            >
              {visit.crewName}也不能來，再找別人
            </button>
          )}
        </>
      )}
      {!showsFound && !needed && (
        <p className="notice notice--warning notice--action">
          <span>{notNeededText(standIn, todayInTaipei())}</span>
          <Link className="button button--secondary button--small" to={schedulePath(visit.caseId, standIn.handedTo?.visitId ?? visit.id)}>
            去排程
          </Link>
        </p>
      )}
      {!showsFound && needed && (
        <>
          <RestPanel
            standIn={standIn}
            busy={busy}
            onPick={(dates) =>
              void act(async () => {
                const moved = { visitId: visit.id, from: dates.startsOn, to: dates.endsOn }
                const standInThen = await withQuestions(moved, await standInApi.open(moved))
                onPlace(moved)
                return standInThen
              })
            }
          />
          {groups.can.length > 0 && (
            <section className="stack" aria-label="可以來">
              <h2 className="section-title">可以來</h2>
              {rows(groups.can)}
            </section>
          )}
          {groups.waiting.length > 0 && (
            <section className="stack" aria-label={`會做${visit.trade}的師傅`}>
              <h2 className="section-title">
                會做{visit.trade}的師傅 <span className="muted">{groups.waiting.length} 位</span>
              </h2>
              {rows(groups.waiting)}
            </section>
          )}
          {groups.can.length + groups.waiting.length + groups.cannot.length === 0 && <p className="empty">通訊錄裡沒有其他會做{visit.trade}的師傅。</p>}
          {groups.cannot.length > 0 && (
            <details className="stand-in-more" open={inCall(groups.cannot) || undefined}>
              <summary>不能來 {groups.cannot.length} 位</summary>
              {rows(groups.cannot)}
            </details>
          )}
          {groups.otherTrades.length > 0 && (
            <details className="stand-in-more" open={inCall(groups.otherTrades) || undefined}>
              <summary>其他工種 {groups.otherTrades.length} 位</summary>
              {rows(groups.otherTrades)}
            </details>
          )}
          <NewCrewContact trade={visit.trade} onAdded={onReload} />
        </>
      )}
    </>
  )
}

export default StandInPage
