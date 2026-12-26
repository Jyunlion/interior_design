import { useState } from 'react'
import type { CaseCrewPrices, CrewContact, CrewPriceMaterial, CrewPriceQuote, CrewPriceRequest } from '../api/types.ts'
import { changedMaterials, updatedLines } from '../lib/crewPriceMaterials.ts'
import { appliedText, applyCrewPrice, changedQuantities, changedWords, draftsOfLines, pricedOldContent, rankQuotes } from '../lib/crewPrices.ts'
import { formatShortDate, todayInTaipei } from '../lib/format.ts'
import type { DraftItem } from '../lib/items.ts'
import CrewChoices from './CrewChoices.tsx'
import CrewPriceQuoteCard from './CrewPriceQuoteCard.tsx'
import DeleteConfirm from './DeleteConfirm.tsx'
import ErrorText from './ErrorText.tsx'
import { casePageApi } from '../api/casePage.ts'
import { crewPricesApi } from '../api/crewPrices.ts'
import { errorMessage } from '../api/request.ts'
import { lineTitle, quantityText } from '../lib/workOrderText.ts'

type Props = {
  caseId: number
  request: CrewPriceRequest
  materials: CrewPriceMaterial[] | undefined
  drafts: DraftItem[]
  editable: boolean
  contacts: CrewContact[]
  onContactAdded: (contact: CrewContact) => void
  onLoaded: (prices: CaseCrewPrices) => void
  onReload: () => void
  onChange: (drafts: DraftItem[]) => void
}

type Used = { before: DraftItem[]; after: DraftItem[]; quote: CrewPriceQuote; replaced?: CrewPriceQuote; text: string }

function CrewPriceRequestCard({ caseId, request, materials, drafts, editable, contacts, onContactAdded, onLoaded, onReload, onChange }: Props) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [used, setUsed] = useState<Used | null>(null)
  const [more, setMore] = useState<number[] | null>(null)
  const [deleting, setDeleting] = useState(false)
  const { quotes, mixedMaterials } = rankQuotes(request.quotes, todayInTaipei())
  const changed = editable ? changedQuantities(request, drafts) : []
  const reselected = changedMaterials(request, materials)
  const updates = updatedLines(request, changed, reselected)
  const matched = editable ? draftsOfLines(request, drafts) : null
  const gone = matched ? request.lines.filter((line) => !matched.has(line.id)) : []
  const told = request.quotes.map((quote) => ({ quote, changed: pricedOldContent(request, quote) })).filter((entry) => changedWords(entry.changed) !== '')
  const toldWords = changedWords({ quantity: told.some((entry) => entry.changed.quantity), material: told.some((entry) => entry.changed.material) })

  async function run(action: () => Promise<CaseCrewPrices | void>): Promise<boolean> {
    setBusy(true)
    try {
      const prices = await action()
      if (prices) {
        onLoaded(prices)
      } else {
        onReload()
      }
      setError('')
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      onReload()
      return false
    } finally {
      setBusy(false)
    }
  }

  async function use(quote: CrewPriceQuote) {
    const applied = applyCrewPrice(drafts, request, quote)
    if (applied.count === 0) {
      setError('這些項目在報價裡都找不到對應的，沒有帶入。')
      return
    }
    if (await run(() => crewPricesApi.use(quote.id, quote.revision, true))) {
      setUsed({ before: drafts, after: applied.drafts, quote, replaced: request.quotes.find((other) => other.used && other.id !== quote.id && !other.changedAfterUse), text: appliedText(quote.crewName, quote, applied) })
      onChange(applied.drafts)
    }
  }

  async function undo() {
    const { quote, replaced } = used ?? {}
    if (used && quote && (await run(() => (replaced ? crewPricesApi.use(replaced.id, replaced.revision, true) : crewPricesApi.use(quote.id, quote.revision, false))))) {
      onChange(used.before)
      setUsed(null)
    }
  }

  async function askMore(crewContactIds: number[]) {
    if (await run(() => crewPricesApi.askMore(request.id, crewContactIds))) {
      setMore(null)
    }
  }

  return (
    <section className="crew-price-request" aria-label={`${request.trade}詢價`}>
      <h3>
        {request.trade}
        <span className="muted">
          {request.lines.length} 項・{formatShortDate(request.createdAt)} 問的
        </span>
      </h3>
      {updates.length > 0 && (
        <div className="notice notice--warning stack">
          {changed.length > 0 && (
            <p>
              問過之後數量有改，師傅看到的還是舊的：
              {changed.map((quantity) => {
                const line = request.lines.find(({ id }) => id === quantity.id)
                return line ? `${lineTitle(line)} ${quantityText(line.quantityMilli, line.unit)} → ${quantityText(quantity.quantityMilli, quantity.unit)}` : ''
              }).join('、')}
            </p>
          )}
          {reselected.length > 0 && (
            <>
              <p>業主選的材料有改，師傅看到的還是舊的：</p>
              <ul className="crew-price-request__changes">
                {reselected.map(({ line, before, after }) => (
                  <li key={line.id}>
                    {lineTitle(line)}：{before || '沒有帶材料'} → {after || '還沒選定'}
                  </li>
                ))}
              </ul>
            </>
          )}
          <button type="button" className="button button--secondary button--small" disabled={busy} onClick={() => void run(() => crewPricesApi.updateQuantities(request.id, updates))}>
            更新師傅看到的{changedWords({ quantity: changed.length > 0, material: reselected.length > 0 })}
          </button>
        </div>
      )}
      {updates.length === 0 && told.length > 0 && <p className="hint">{toldWords}更新過，師傅的連結已經是新的，會標出原本的{toldWords}。記得把連結再傳給{told.map(({ quote }) => quote.crewName).join('、')}說一聲。</p>}
      {gone.length > 0 && <p className="hint">報價裡找不到這幾項（改名或刪了），不會帶入：{gone.map(lineTitle).join('、')}</p>}
      {mixedMaterials && <p className="notice notice--warning">有人含料、有人不含料，總價不能直接比。</p>}
      {used && used.after === drafts && (
        <div className="notice notice--action" role="status">
          <span>{used.text}</span>
          <button type="button" className="button button--secondary button--small" disabled={busy} onClick={() => void undo()}>
            復原
          </button>
        </div>
      )}
      <ErrorText message={error} />
      <ul className="crew-price-request__quotes">
        {quotes.map((ranked) => (
          <CrewPriceQuoteCard
            key={ranked.quote.id}
            caseId={caseId}
            request={request}
            ranked={ranked}
            changed={told.find(({ quote }) => quote === ranked.quote)?.changed ?? null}
            busy={busy}
            onUse={editable ? () => void use(ranked.quote) : undefined}
            onStopLink={() => void run(() => casePageApi.revokeShareLink(ranked.quote.shareToken))}
            onRenewLink={() => void run(() => crewPricesApi.renewLink(ranked.quote.id))}
            onShared={onReload}
          />
        ))}
      </ul>
      {more && (
        <div className="stack">
          <CrewChoices contacts={contacts} trade={request.trade} asked={request.quotes.map((quote) => quote.crewContactId)} chosen={more} onChange={setMore} onAdded={onContactAdded} />
          <div className="button-row button-row--split">
            <button type="button" className="button button--secondary button--small" onClick={() => setMore(null)}>
              取消
            </button>
            <button type="button" className="button button--primary button--small" disabled={busy || more.length === 0} onClick={() => void askMore(more)}>
              產生連結
            </button>
          </div>
        </div>
      )}
      {deleting && (
        <DeleteConfirm label={`這次${request.trade}詢價`} consequence="師傅的連結會失效，報過的價錢也會刪掉；已經帶入報價的成本不變。" onDelete={() => crewPricesApi.remove(request.id).then(onLoaded)} onCancel={() => setDeleting(false)} />
      )}
      {!more && !deleting && (
        <div className="crew-price-quote__actions">
          <button type="button" className="button button--danger-text button--small" onClick={() => setDeleting(true)}>
            刪除這次詢價
          </button>
          {editable && (
            <button type="button" className="button button--quiet button--small" onClick={() => setMore([])}>
              再問一位師傅
            </button>
          )}
        </div>
      )}
    </section>
  )
}

export default CrewPriceRequestCard
