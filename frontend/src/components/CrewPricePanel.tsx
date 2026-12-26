import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router'
import type { CaseCrewPrices, CrewContact } from '../api/types.ts'
import { askableTrades, uncostedItems } from '../lib/crewPrices.ts'
import type { DraftItem } from '../lib/items.ts'
import { revealWhenSettled } from '../lib/reveal.ts'
import { useFreshLoad } from '../lib/useFreshLoad.ts'
import { useLatestRequest } from '../lib/useLatestRequest.ts'
import CrewPriceAsk from './CrewPriceAsk.tsx'
import CrewPriceRequestCard from './CrewPriceRequestCard.tsx'
import ErrorText from './ErrorText.tsx'
import '../styles/crew-price.css'
import { casePageApi } from '../api/casePage.ts'
import { crewPricesApi } from '../api/crewPrices.ts'
import { errorMessage } from '../api/request.ts'
import { crewPricesAnchor } from '../lib/casePlaces.ts'

type Props = {
  caseId: number
  drafts: DraftItem[]
  editable: boolean
  compact?: boolean
  asking: boolean
  onAskingChange: (asking: boolean) => void
  onChange: (drafts: DraftItem[]) => void
}

function answeredText(prices: CaseCrewPrices): string {
  const quotes = prices.requests.flatMap((request) => request.quotes)
  return `問了 ${quotes.length} 位，${quotes.filter((quote) => quote.result).length} 位報了`
}

function AskRow({ uncosted, button }: { uncosted: number; button: ReactNode }) {
  return (
    <div className="crew-prices-ask">
      <span className="muted">{uncosted > 0 ? `${uncosted} 項還不知道成本，先問師傅再報給業主` : '想再確認師傅的價錢'}</span>
      {button}
    </div>
  )
}

function CrewPricePanel({ caseId, drafts, editable, compact = false, asking, onAskingChange, onChange }: Props) {
  const arrived = useLocation().hash === `#${crewPricesAnchor}`
  const [prices, setPrices] = useState<CaseCrewPrices | null>(null)
  const [contacts, setContacts] = useState<CrewContact[]>([])
  const [open, setOpen] = useState(arrived)
  const [error, setError] = useState('')
  const panel = useRef<HTMLDetailsElement>(null)

  const { load: reload, changed } = useFreshLoad(
    caseId,
    () => crewPricesApi.list(caseId),
    (loaded) => setPrices(Array.isArray(loaded?.requests) ? loaded : null),
    (failure) => setError(errorMessage(failure)),
  )
  const startSeen = useLatestRequest()

  function showChanged(next: CaseCrewPrices) {
    startSeen()
    setPrices(next)
    changed()
  }

  const hasRequests = (prices?.requests.length ?? 0) > 0

  useEffect(() => {
    if (arrived && hasRequests && panel.current) {
      return revealWhenSettled(panel.current)
    }
    return undefined
  }, [arrived, hasRequests])

  useEffect(() => {
    if (asking || open) {
      casePageApi
        .listCrewContacts()
        .then((listed) => setContacts(Array.isArray(listed) ? listed : []))
        .catch((failure) => setError(errorMessage(failure)))
    }
  }, [asking, open])

  const unseen = useMemo(() => prices?.requests.flatMap((request) => request.quotes).filter((quote) => quote.unseen) ?? [], [prices])

  useEffect(() => {
    if (open && unseen.length > 0) {
      const isLatest = startSeen()
      crewPricesApi
        .markSeen(caseId, unseen.map(({ id, revision }) => ({ id, revision })))
        .then((seen) => isLatest() && setPrices(seen))
        .catch(() => undefined)
    }
  }, [caseId, open, unseen, startSeen])

  if (!prices || (!hasRequests && !editable)) {
    return <ErrorText message={error} />
  }

  const contactAdded = (contact: CrewContact) => setContacts((current) => [...current, contact])
  const canAsk = editable && askableTrades(drafts).length > 0
  const askButton = canAsk && (
    <button type="button" className={`button ${hasRequests ? 'button--block button--quiet' : compact ? 'button--secondary button--small' : 'button--block button--secondary'}`} onClick={() => onAskingChange(true)}>
      {hasRequests ? '再問別的工種' : '向師傅詢價'}
    </button>
  )
  const form = asking && (
    <section className="card stack" aria-label="向師傅詢價">
      <h2 className="section-title">向師傅詢價</h2>
      <CrewPriceAsk
        drafts={drafts}
        contacts={contacts}
        location={prices.location}
        materials={prices.materials}
        onContactAdded={contactAdded}
        onClose={() => onAskingChange(false)}
        onAsk={async (input) => {
          showChanged(await crewPricesApi.ask(caseId, input))
          onAskingChange(false)
          setOpen(true)
        }}
      />
    </section>
  )

  if (!hasRequests) {
    return (
      <>
        <ErrorText message={error} />
        {form || (compact && canAsk ? <AskRow uncosted={uncostedItems(drafts)} button={askButton} /> : askButton)}
      </>
    )
  }
  return (
    <details ref={panel} id={crewPricesAnchor} className="crew-prices" open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>
        <span className="crew-prices__title">師傅報價</span>
        <span className="muted">{answeredText(prices)}</span>
        {!open && unseen.length > 0 && <span className="badge badge--warning">{unseen.length} 份新的</span>}
      </summary>
      <ErrorText message={error} />
      {!editable && <p className="hint">這份報價已經送出，成本要開新版草稿才能改。</p>}
      {prices.requests.map((request) => (
        <CrewPriceRequestCard caseId={caseId} key={request.id} request={request} materials={prices.materials} drafts={drafts} editable={editable} contacts={contacts} onContactAdded={contactAdded} onLoaded={showChanged} onReload={reload} onChange={onChange} />
      ))}
      {form || askButton}
    </details>
  )
}

export default CrewPricePanel
