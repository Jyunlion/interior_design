import { useState } from 'react'
import { errorMessage } from '../../api/request.ts'
import type { CrewContact, CrewPriceRequest } from '../../api/types.ts'
import { readCrewQuote, type CrewQuoteText } from '../../lib/crewQuoteText.ts'
import { crewsForTrade } from '../../lib/crewPrices.ts'
import { formatMoney, formatShortDate } from '../../lib/format.ts'
import type { PastedDecision, PriceTarget } from '../../lib/pastedCrewQuote.ts'
import { sameTrade } from '../../lib/tradeKey.ts'
import { useKeepTyping } from '../../lib/unsavedEdits.ts'
import ErrorText from '../ErrorText.tsx'
import NewCrewContact from '../NewCrewContact.tsx'
import PastedReview from './PastedReview.tsx'
import '../../styles/crew-paste.css'

export type PasteSetup = { request?: CrewPriceRequest; targets: PriceTarget[]; withoutQuantity: number }

type Props = {
  trades: string[]
  trade?: string
  contacts: CrewContact[]
  crewName?: string
  place: string
  setupFor: (trade: string) => PasteSetup
  actions: { label: string; bring: boolean }[]
  tellsClient?: boolean
  onContactAdded?: (contact: CrewContact) => void
  onSave: (decision: PastedDecision, setup: PasteSetup, bring: boolean) => Promise<void>
  onClose: () => void
}

const longestSource = 5000

function PasteCrewQuote({ trades, trade: firstTrade = '', contacts, crewName, place, setupFor, actions, tellsClient = false, onContactAdded, onSave, onClose }: Props) {
  const [trade, setTrade] = useState(firstTrade || (trades.length === 1 ? trades[0] : ''))
  const [contactId, setContactId] = useState(0)
  const [source, setSource] = useState('')
  const [reading, setReading] = useState<{ read: CrewQuoteText; setup: PasteSetup } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const { form } = useKeepTyping<HTMLDivElement>({ value: [source, contactId], what: '師傅傳來的報價' })
  const contact = contacts.find(({ id }) => id === contactId)
  const crew = { contactId: contact?.id ?? 0, name: crewName ?? contact?.name ?? '' }
  const shownTrades = [...trades, ...(contact?.trades ?? []).filter((own) => !trades.some((known) => sameTrade(known, own)))]
  const { matching, others } = crewsForTrade(contacts, trade)
  const hints = { crewNames: contacts.flatMap(({ name, aliases }) => [name, ...(aliases ?? [])]).concat(crewName ?? []), trade }
  const preview = source.trim() ? readCrewQuote(source, hints) : null
  const found = preview ? preview.rows.length : 0
  const readable = preview !== null && (found > 0 || preview.total !== null)
  const missing = !crew.name ? '先選是哪位師傅' : !trade.trim() ? '先選工種' : !source.trim() ? '先貼上文字' : readable ? '' : '找不到項目和價錢'
  const earlier = reading?.setup.request?.quotes.find((quote) => quote.result && (contactId ? quote.crewContactId === contactId : quote.crewName === crew.name))
  const compared = (reading?.setup.request?.quotes ?? []).filter((quote) => quote.result && quote !== earlier).length

  function chooseContact(id: number, chosen = contacts.find((each) => each.id === id)) {
    setContactId(id)
    const own = chosen?.trades ?? []
    if (!trade && own.length === 1) {
      setTrade(trades.find((known) => sameTrade(known, own[0])) ?? own[0])
    }
  }

  async function save(decision: PastedDecision, bring: boolean) {
    if (!reading) {
      return
    }
    setBusy(true)
    setError('')
    try {
      await onSave(decision, reading.setup, bring)
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

  if (reading) {
    return (
      <div ref={form} className="stack">
        <PastedReview read={reading.read} source={source} trade={trade.trim()} crew={crew} targets={reading.setup.targets} place={place} actions={actions} tellsClient={tellsClient} busy={busy} onBack={() => setReading(null)} onSave={(decision, bring) => void save(decision, bring)}>
          {earlier?.result && (
            <p className="notice notice--warning">
              {crew.name}
              {earlier.submittedAt && ` ${formatShortDate(earlier.submittedAt)} `}已經報過 {formatMoney(earlier.result.total)}，存了會換成這份。
            </p>
          )}
          {compared > 0 && <p className="hint">會和另外 {compared} 位師傅的報價放在同一張表比。</p>}
          {reading.setup.withoutQuantity > 0 && (
            <p className="hint">
              {place}裡還有 {reading.setup.withoutQuantity} 項沒填數量，這裡選不到，要先填數量。
            </p>
          )}
        </PastedReview>
        <details className="pasted-source">
          <summary>師傅傳的原文</summary>
          <p className="pre-wrap">{source.trim()}</p>
        </details>
        <ErrorText message={error} reveal />
      </div>
    )
  }

  const option = (each: CrewContact) => (
    <option key={each.id} value={each.id}>
      {each.name}
      {each.trades.length > 0 && `（${each.trades.join('、')}）`}
    </option>
  )
  return (
    <div ref={form} className="stack">
      {crewName === undefined && (
        <>
          <div className="pasted-crew">
            <label className="field">
              <span>哪位師傅傳的</span>
              <select className="input" value={contactId} onChange={(event) => chooseContact(Number(event.target.value))}>
                <option value={0} disabled>
                  請選師傅
                </option>
                {trade && matching.length > 0 ? (
                  <>
                    <optgroup label={trade}>{matching.map(option)}</optgroup>
                    {others.length > 0 && <optgroup label="其他工種">{others.map(option)}</optgroup>}
                  </>
                ) : (
                  contacts.map(option)
                )}
              </select>
            </label>
            <NewCrewContact
              trade={trade}
              onAdded={(added) => {
                onContactAdded?.(added)
                chooseContact(added.id, added)
              }}
            />
          </div>
          {shownTrades.length > 0 ? (
            <div className="chip-row" role="group" aria-label="哪個工種">
              {shownTrades.map((each) => (
                <button key={each} type="button" className={`chip-link${sameTrade(each, trade) ? ' chip-link--active' : ''}`} aria-pressed={sameTrade(each, trade)} onClick={() => setTrade(each)}>
                  {each}
                </button>
              ))}
            </div>
          ) : (
            <label className="field">
              <span>哪個工種</span>
              <input className="input" value={trade} maxLength={40} placeholder="例：水電" onChange={(event) => setTrade(event.target.value)} />
            </label>
          )}
        </>
      )}
      <label className="field">
        <span>師傅傳的文字</span>
        <textarea className="input pasted-text" rows={5} value={source} maxLength={longestSource} placeholder={'在 LINE 長按訊息複製，貼在這裡，例：\n插座 12個 @350\n開關 8個 300\n浴室防水 1萬8\n以上不含料'} onChange={(event) => setSource(event.target.value)} />
      </label>
      {preview && (
        <p className="hint" role="status">
          {readable ? `看到${found > 0 ? ` ${found} 項` : ''}${preview.total === null ? '' : `${found > 0 ? '，' : ''}總共 ${formatMoney(preview.total)}`}。` : '找不到項目和價錢，看看是不是少貼了幾行。'}
        </p>
      )}
      <p className="hint">原文會留著，之後在這位師傅的報價裡看得到。不會傳給業主。</p>
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" onClick={onClose}>
          取消
        </button>
        <button type="button" className="button button--primary" disabled={missing !== ''} onClick={() => preview && setReading({ read: preview, setup: setupFor(trade.trim()) })}>
          {missing || '一項一項看'}
        </button>
      </div>
    </div>
  )
}

export default PasteCrewQuote
