import { laterItemsApi } from '../api/laterItems.ts'
import type { LeftOutItem, Quote } from '../api/types.ts'
import { agreedDesignCredit } from './designCredit.ts'
import { filledExclusions } from './exclusions.ts'
import { formatMoney, parseMoney } from './format.ts'
import { wrongCells } from './itemIssues.ts'
import { toDraftItems, toLineItems, type DraftItem } from './items.ts'
import { clearLocalQuote, loadLocalQuote, saveLocalQuote } from './localDrafts.ts'
import { withLeftOut, type GoneItem } from './leftOut.ts'
import { loweredItems, lostCosts, postponedItems, triedDrafts, tryQuote, type QuoteTrial, type TrialBase, type TrialResult } from './quoteTrial.ts'
import { clearLocalTrial } from './quoteTrialDraft.ts'
import { quotesApi } from '../api/quotes.ts'

export type TrialContent = { drafts: DraftItem[]; terms: string; exclusions: string[]; leftOut: LeftOutItem[]; discount: string; taxRate: number; designCreditApplied: boolean }

const discountText = (amount: number) => (amount > 0 ? String(amount) : '')

export function trialContent(quote: Quote): TrialContent {
  const local = loadLocalQuote(quote)
  return {
    drafts: local?.drafts ?? toDraftItems(quote.items),
    terms: local?.terms ?? quote.terms,
    exclusions: local?.exclusions ?? quote.exclusions ?? [],
    leftOut: local?.leftOut ?? quote.leftOut ?? [],
    discount: local?.discount ?? discountText(quote.discount),
    taxRate: local?.taxRate ?? quote.taxRate ?? 0,
    designCreditApplied: local?.designCreditApplied ?? quote.designCreditApplied ?? false,
  }
}

export function trialBase(quote: Quote, content: TrialContent): TrialBase {
  return {
    drafts: content.drafts,
    discount: Math.max(parseMoney(content.discount) ?? 0, 0),
    taxRate: content.taxRate,
    designCredit: content.designCreditApplied ? agreedDesignCredit(quote) : 0,
  }
}

type Written = { proposed: number; unwritten: number }

function appliedNotice(result: TrialResult, { proposed, unwritten }: Written): string {
  const { before, after, steps } = result
  const uncosted = lostCosts(result)
  const later = steps.find(({ kind }) => kind === 'later')?.count ?? 0
  const change = before.total - after.total
  return [`已照試算改好，${change >= 0 ? '少' : '多'} ${formatMoney(Math.abs(change))}`, later > 0 ? `${later} 項留在案件的「之後再做」` : '', uncosted > 0 ? `${uncosted} 項的成本還沒填` : '', loweredItems(result) > 0 ? '降的單價只算這位客人，項目庫不變' : '', proposed > 0 ? `「不含這些」多了 ${proposed} 條待確認` : '', unwritten > 0 ? `還有 ${unwritten} 項寫不下，請自己補` : ''].filter(Boolean).join('，')
}

export async function rewriteQuote(quote: Quote, rewrite: (target: Quote, content: TrialContent) => TrialContent): Promise<{ quote: Quote; saved: boolean }> {
  const target = quote.status === 'sent' ? await quotesApi.reviseQuote(quote.id) : quote
  const content = trialContent(target)
  const next = rewrite(target, content)
  saveLocalQuote(target, next)
  if (wrongCells(next.drafts).length > 0) {
    return { quote: target, saved: false }
  }
  try {
    await quotesApi.updateQuote(target.id, toLineItems(next.drafts).items, next.terms, parseMoney(next.discount) ?? 0, next.taxRate, next.designCreditApplied, filledExclusions(next.exclusions), next.leftOut)
    clearLocalQuote(target.id)
    return { quote: target, saved: true }
  } catch (failure) {
    if (target === quote) {
      saveLocalQuote(quote, content)
      throw failure
    }
    return { quote: target, saved: false }
  }
}

function goneItems(lines: TrialResult['lines']): GoneItem[] {
  return lines.flatMap(({ item, edit }) => (edit?.how === 'later' || edit?.how === 'drop' ? [{ item, how: edit.how }] : []))
}

export async function applyQuoteTrial(quote: Quote, trial: QuoteTrial): Promise<{ quote: Quote; notice: string }> {
  const tried = tryQuote(trialBase(quote, trialContent(quote)), trial)
  await laterItemsApi.postpone(quote.caseId, { batch: trial.id, taxRate: quote.taxRate ?? 0, items: postponedItems(tried, trial) })
  let wrote: Written = { proposed: 0, unwritten: 0 }
  const written = await rewriteQuote(quote, (target, content) => {
    const base = trialBase(target, content)
    const { lines, after } = tryQuote(base, trial)
    const drafts = triedDrafts(base, trial)
    const { exclusions, leftOut, ...counts } = withLeftOut(content, goneItems(lines), drafts)
    wrote = counts
    return { ...content, drafts, discount: discountText(after.discount), exclusions, leftOut }
  })
  clearLocalTrial(quote.id)
  return { quote: written.quote, notice: appliedNotice(tried, wrote) }
}
