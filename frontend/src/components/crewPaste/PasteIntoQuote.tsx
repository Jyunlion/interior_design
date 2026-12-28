import { crewPricesApi } from '../../api/crewPrices.ts'
import type { CaseCrewPrices, CrewContact } from '../../api/types.ts'
import { askableLines, askableTrades, costFromCrew, type CostFromCrew } from '../../lib/crewPrices.ts'
import { insertInSiteOrder, type DraftItem } from '../../lib/items.ts'
import { addedDrafts, crewAmountsOf, pastedQuoteOf, pasteInput, requestToJoin, targetsInQuote, type PastedDecision } from '../../lib/pastedCrewQuote.ts'
import { sameTrade } from '../../lib/tradeKey.ts'
import PasteCrewQuote, { type PasteSetup } from './PasteCrewQuote.tsx'

type Props = {
  caseId: number
  drafts: DraftItem[]
  prices: CaseCrewPrices
  contacts: CrewContact[]
  trade: string
  onContactAdded: (contact: CrewContact) => void
  onSaved: (prices: CaseCrewPrices, drafts: DraftItem[], used: CostFromCrew | null, clientExclusions: string[]) => void
  onClose: () => void
}

const actions = [
  { label: '先放進比較', bring: false },
  { label: '帶進成本', bring: true },
]

function PasteIntoQuote({ caseId, drafts, prices, contacts, trade, onContactAdded, onSaved, onClose }: Props) {
  const inQuote = askableTrades(drafts)
  const trades = [...inQuote, ...prices.requests.map((request) => request.trade).filter((asked, index, all) => !inQuote.some((known) => sameTrade(known, asked)) && all.findIndex((other) => sameTrade(other, asked)) === index)]

  function setupFor(chosen: string): PasteSetup {
    const request = requestToJoin(prices.requests, chosen)
    return { request, targets: targetsInQuote(request, drafts, chosen), withoutQuantity: askableLines(drafts, chosen).withoutQuantity }
  }

  async function save(decision: PastedDecision, { request }: PasteSetup, bring: boolean) {
    const input = pasteInput(decision, request, prices.location)
    const saved = await crewPricesApi.paste(caseId, input)
    const added = addedDrafts(decision.costed, decision.trade)
    const withNew = added.length > 0 ? insertInSiteOrder(drafts, added) : drafts
    const pasted = pastedQuoteOf(saved, input)
    const used = bring && pasted ? costFromCrew(withNew, pasted.request, pasted.quote, drafts, crewAmountsOf(decision.costed, pasted.request)) : null
    if (!used || !pasted) {
      onSaved(saved, withNew, null, decision.clientExclusions)
      return
    }
    try {
      onSaved(await crewPricesApi.use(pasted.quote.id, pasted.quote.revision, true), used.after, used, decision.clientExclusions)
    } catch {
      onSaved(saved, withNew, null, decision.clientExclusions)
    }
  }

  return <PasteCrewQuote trades={trades} trade={trade} contacts={contacts} place="報價" setupFor={setupFor} actions={actions} tellsClient onContactAdded={onContactAdded} onSave={save} onClose={onClose} />
}

export default PasteIntoQuote
