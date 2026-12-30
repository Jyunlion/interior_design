import { type ReactNode, useEffect, useId, useRef, useState } from 'react'
import type { Crew, CrewAssignmentInput, CrewBookEntry, CrewContact } from '../../api/types.ts'
import { bookedSoon, crewWhereabouts } from '../../lib/crewBook.ts'
import { crewOptions } from '../../lib/crews.ts'
import type { Needed } from '../../lib/useLoaded.ts'
import { type CrewPick, crewPickOf, crewPicks, tradePicks } from '../../lib/visitPicks.ts'
import { WeeksScale, WeeksTape } from '../crews/WeeksTape.tsx'
import LookupNote from '../LookupNote.tsx'
import TradeIcon from '../TradeIcon.tsx'
import '../../styles/crew-book.css'

type Who = Pick<CrewAssignmentInput, 'trade' | 'crewName' | 'crewPhone'>

type Answering = 'picking' | 'typing' | 'answered'

type Props = {
  who: Who
  inQuote: string[]
  siteVisits: { trade: string }[]
  crews: Crew[]
  contacts: CrewContact[]
  book: Needed & { value: CrewBookEntry[] | null }
  today: string
  onChange: (patch: Partial<Who>) => void
  onType: (name: string) => void
  typesCrew: boolean
  onTypesCrew: (typing: boolean) => void
}

const crewsShown = 4

function WhoPicker({ who, inQuote, siteVisits, crews, contacts, book, today, onChange, onType, typesCrew, onTypesCrew }: Props) {
  const listId = useId()
  const [trading, setTrading] = useState<Answering>(who.trade ? 'answered' : 'picking')
  const [choosesCrew, setChoosesCrew] = useState(!who.crewName)
  const [showsAll, setShowsAll] = useState(false)
  const [moved, setMoved] = useState(false)
  const { needed, others } = tradePicks(inQuote, siteVisits, crews)
  const entries = book.value ?? []
  const picks = crewPicks(who.trade, crews, contacts, entries)
  const typing = typesCrew || (choosesCrew && picks.length === 0)
  const listed = showsAll ? picks : picks.slice(0, crewsShown)

  function askTrade(answering: Answering) {
    setMoved(true)
    setTrading(answering)
  }

  function pickTrade(trade: string) {
    onChange({ trade })
    askTrade('answered')
  }

  function chooseCrew(choosing: boolean) {
    setMoved(true)
    setChoosesCrew(choosing)
  }

  function pickCrew({ name, phone }: CrewPick) {
    onChange({ crewName: name, crewPhone: phone })
    onTypesCrew(false)
    chooseCrew(false)
  }

  function typeCrew(name: string) {
    onType(name)
    onTypesCrew(true)
  }

  function backToList() {
    onTypesCrew(false)
    chooseCrew(true)
  }

  const tradeButton = (trade: string, className: string) => (
    <button key={trade} type="button" className={className} aria-pressed={trade === who.trade} onClick={() => pickTrade(trade)}>
      <TradeIcon trade={trade} size={className === 'trade-tile' ? 'large' : 'small'} />
      {trade}
    </button>
  )

  return (
    <>
      {trading === 'answered' && (
        <Step className="visit-answer" label={`工種：${who.trade}`} takesFocus={moved}>
          <TradeIcon trade={who.trade} size="large" />
          <strong className="visit-answer__name">{who.trade}</strong>
          <button type="button" className="button button--quiet button--small" onClick={() => askTrade('picking')}>
            換工種
          </button>
        </Step>
      )}
      {trading === 'picking' && (
        <Step className="who-ask" label="哪個工種" takesFocus={moved}>
          <h3 className="visit-ask__title">哪個工種？</h3>
          {needed.length > 0 && (
            <>
              <p className="visit-ask__from">報價裡還沒排的</p>
              <div className="trade-tiles">{needed.map((trade) => tradeButton(trade, 'trade-tile'))}</div>
            </>
          )}
          <div className="chip-row">
            {others.map((trade) => tradeButton(trade, 'chip-link'))}
            <button type="button" className="chip-link chip-link--add" onClick={() => askTrade('typing')}>
              ＋ 其他工種
            </button>
          </div>
        </Step>
      )}
      {trading === 'typing' && (
        <div className="visit-typed">
          <label className="field">
            <span>工種</span>
            <input className="input" placeholder="例：水電" value={who.trade} autoFocus onChange={(event) => onChange({ trade: event.target.value })} />
          </label>
          <button type="button" className="button button--quiet button--small" onClick={() => askTrade('picking')}>
            選常用工種
          </button>
        </div>
      )}
      {who.trade.trim() && !typing && !choosesCrew && <ChosenCrew pick={crewPickOf(who.crewName, who.crewPhone, contacts, entries)} today={today} takesFocus={moved} onChange={() => chooseCrew(true)} />}
      {who.trade.trim() && !typing && choosesCrew && (
        <Step className="who-ask" label="哪位師傅" takesFocus={moved && trading !== 'typing'}>
          <h3 className="visit-ask__title">
            哪位師傅？ <span className="muted">可以之後再選</span>
          </h3>
          <div className="crew-picks">
            {picks.some((pick) => bookedSoon(pick, today)) && <WeeksScale today={today} />}
            <ul className="group">
              {listed.map((pick) => (
                <li key={pick.name}>
                  <button type="button" className="crew-pick" aria-pressed={pick.name === who.crewName} onClick={() => pickCrew(pick)}>
                    <CrewLines pick={pick} today={today} known={book.phase === 'ready'} />
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <LookupNote need={book} loading="正在查誰有空…" failed="沒查到師傅這兩週排在哪裡，一樣可以選。" />
          <div className="chip-row">
            {picks.length > listed.length && (
              <button type="button" className="chip-link" onClick={() => setShowsAll(true)}>
                還有 {picks.length - listed.length} 位 ▾
              </button>
            )}
            <button type="button" className="chip-link chip-link--add" onClick={() => onTypesCrew(true)}>
              ＋ 其他師傅
            </button>
          </div>
        </Step>
      )}
      {who.trade.trim() && typing && (
        <div className="grid-2">
          <label className="field">
            <span>師傅</span>
            <input className="input" placeholder="例：阿明" list={`${listId}-crews`} value={who.crewName} autoFocus={typesCrew} onChange={(event) => typeCrew(event.target.value)} />
            <datalist id={`${listId}-crews`}>
              {crewOptions(crews, who.trade).map((crew) => (
                <option key={`${crew.name}-${crew.trade}`} value={crew.name} label={[crew.trade, crew.phone].filter(Boolean).join('・')} />
              ))}
            </datalist>
          </label>
          <label className="field">
            <span>師傅電話（選填）</span>
            <input className="input" type="tel" value={who.crewPhone} onChange={(event) => onChange({ crewPhone: event.target.value })} />
          </label>
          {picks.length > 0 && (
            <button type="button" className="button button--quiet button--small visit-typed__back" onClick={backToList}>
              選做過的師傅
            </button>
          )}
        </div>
      )}
    </>
  )
}

function Step({ className, label, takesFocus, children }: { className: string; label: string; takesFocus: boolean; children: ReactNode }) {
  const step = useRef<HTMLDivElement>(null)
  const [startsFocused] = useState(takesFocus)
  useEffect(() => {
    if (startsFocused) {
      step.current?.focus({ preventScroll: true })
    }
  }, [startsFocused])
  return (
    <div ref={step} tabIndex={-1} role="group" aria-label={label} className={className}>
      {children}
    </div>
  )
}

function CrewLines({ pick, today, known }: { pick: CrewPick; today: string; known: boolean }) {
  return (
    <>
      <span className="crew-pick__who">
        <strong>{pick.name}</strong>
        <span className="muted">{pick.inBook ? known && crewWhereabouts(pick.visits, today, pick.lastCase) : '還沒在通訊錄'}</span>
        {pick.memo && <span className="muted crew-pick__memo">「{pick.memo}」</span>}
      </span>
      {bookedSoon(pick, today) && <WeeksTape visits={pick.visits} today={today} />}
    </>
  )
}

function ChosenCrew({ pick, today, takesFocus, onChange }: { pick: CrewPick; today: string; takesFocus: boolean; onChange: () => void }) {
  return (
    <Step className="visit-answer visit-answer--crew" label={`師傅：${pick.name}`} takesFocus={takesFocus}>
      <div className="visit-answer__name crew-pick__who">
        <strong>{pick.name}</strong>
        {pick.phone && <span className="muted">{pick.phone}</span>}
      </div>
      <button type="button" className="button button--quiet button--small" onClick={onChange}>
        換師傅
      </button>
      {bookedSoon(pick, today) && <WeeksTape visits={pick.visits} today={today} />}
    </Step>
  )
}

export default WhoPicker
