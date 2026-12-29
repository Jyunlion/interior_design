import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { Link } from 'react-router'
import { casePageApi } from '../../api/casePage.ts'
import { cashGapApi, type CashGapSuggestion, type InstallmentTermsChange } from '../../api/cashGap.ts'
import { needsApi } from '../../api/clientLists.ts'
import { errorMessage } from '../../api/request.ts'
import type { CatalogItem, LeftOutItem, Payments, PaymentMilestone, Quote } from '../../api/types.ts'
import { needsPath } from '../../lib/casePlaces.ts'
import { suggestionText, undone } from '../../lib/cashGap.ts'
import { defaultUnitCandidates } from '../../lib/defaultUnit.ts'
import type { EstimateComparison } from '../../lib/estimateCompare.ts'
import { focusIsLost } from '../../lib/focus.ts'
import { unbrokenMoney } from '../../lib/format.ts'
import { optionsPath } from '../../lib/furnishings.ts'
import type { DraftItem } from '../../lib/items.ts'
import { applyChanges, keepQuoted } from '../../lib/listQuote.ts'
import { loadWithin } from '../../lib/loadWithin.ts'
import { finalPath } from '../../lib/listEntry.ts'
import { backToQuote } from '../../lib/quoteLinks.ts'
import { termsMismatchWarning } from '../../lib/milestoneSplit.ts'
import { type CheckedList, type Finding, type LoadedForCheck, sendFindings } from '../../lib/quoteSendCheck.ts'
import { revealHeading } from '../../lib/reveal.ts'
import { signedMoney } from '../../lib/selectionPrice.ts'
import { studioLink } from '../../lib/studioProfile.ts'
import { catalogFor } from '../../lib/useDefaultUnitGuard.ts'
import type { MissingItemsState } from '../../lib/useMissingItems.ts'
import { useSingleRun } from '../../lib/useSingleRun.ts'
import type { StudioGate } from '../../lib/useStudioGate.ts'
import DefaultUnitRows from '../DefaultUnitRows.tsx'
import ErrorText from '../ErrorText.tsx'
import ListItemsSheet from '../ListItemsSheet.tsx'
import LoadRetryNotice from '../LoadRetryNotice.tsx'
import OpenNeedRows from '../OpenNeedRows.tsx'
import CashRow from './CashRow.tsx'
import CheckRow from './CheckRow.tsx'
import ListRow from './ListRow.tsx'
import '../../styles/quote-check.css'

export type QuoteSendCheckProps = {
  quote: Quote
  drafts: DraftItem[]
  exclusions: string[]
  leftOut: LeftOutItem[]
  dirty: boolean
  lists: CheckedList[]
  studioGate: StudioGate
  comparison: EstimateComparison | null
  explained: boolean
  unusedCredit: number
  milestones: PaymentMilestone[] | null
  isRevision: boolean
  missing: MissingItemsState
  onItems: (items: DraftItem[]) => void
  onUnit: (key: string, match: CatalogItem) => void
  onConfirmWording: () => void
  onCredit: () => void
  onInstallments: (payments: Payments) => void
  onSetMilestones: () => void
  onFixWording: () => void
  onSeeEstimate: () => void
  onSave: () => Promise<boolean>
  onAsking: () => void
  onSend: () => void
}

type Done = { text: string; warning?: string; undo: () => Promise<void> }

function QuoteSendCheck(props: QuoteSendCheckProps) {
  const { quote, drafts, exclusions, leftOut, dirty, lists, studioGate, milestones, isRevision, missing, onSave, onAsking, onSend } = props
  const caseId = quote.caseId
  const [loaded, setLoaded] = useState<LoadedForCheck | null>(null)
  const [failed, setFailed] = useState<string[]>([])
  const [rounds, setRounds] = useState(0)
  const [seen, setSeen] = useState<string[]>([])
  const [forgotten, setForgotten] = useState<string[]>([])
  const [adding, setAdding] = useState<Extract<Finding, { kind: 'list' }> | null>(null)
  const [done, setDone] = useState<Done | null>(null)
  const [error, setError] = useState('')
  const heading = useRef<HTMLHeadingElement>(null)
  const sendsWhenClear = useRef(true)
  const work = useSingleRun()

  function findingsBesides(known: string[]): Finding[] {
    return loaded
      ? sendFindings({
          drafts,
          exclusions,
          leftOut,
          studioGaps: studioGate.unasked,
          comparison: props.comparison,
          unusedCredit: props.unusedCredit,
          milestones,
          isRevision,
          usualTitle: !missing.seen && missing.main.length + missing.lessons.length > 0 ? missing.title : '',
          remembered: [...(missing.usual?.unneeded ?? []), ...forgotten, ...known],
          loaded,
        })
      : []
  }

  async function load() {
    const missed: string[] = []
    const reading = async <T,>(name: string, read: () => Promise<T>): Promise<T | undefined> => {
      try {
        return await loadWithin(read)
      } catch {
        missed.push(name)
        return undefined
      }
    }
    const names = defaultUnitCandidates(drafts)
    const [needs, catalog, selections, gap, listed] = await Promise.all([
      reading('需求清單', () => needsApi.list(caseId)),
      names.length > 0 ? reading('項目庫', () => catalogFor(names)) : undefined,
      isRevision ? undefined : reading('選材', () => casePageApi.listSelections(caseId)),
      isRevision || !milestones?.length ? undefined : reading('墊款試算', () => cashGapApi.caseCashGap(caseId)),
      Promise.all(isRevision ? [] : lists.map(async ({ list, listed: known }) => ({ list, listed: known ?? (await reading(list.name, () => list.load(caseId))) ?? null }))),
    ])
    setLoaded({ needs: needs?.needs ?? [], catalog, selections: Array.isArray(selections) ? selections : [], gap, lists: listed })
    setFailed(missed)
    if (missed.length === 0) {
      setRounds((count) => count + 1)
    } else {
      onAsking()
    }
  }

  function send() {
    if (studioGate.unasked.length > 0) {
      studioGate.dismiss()
    }
    onSend()
  }

  const start = useEffectEvent(() => void work.run(load))
  useEffect(() => start(), [])

  const decide = useEffectEvent(() => {
    if (sendsWhenClear.current && findingsBesides(seen).length === 0) {
      send()
      return
    }
    onAsking()
    revealHeading(heading.current)
  })
  useEffect(() => {
    if (rounds > 0) {
      decide()
    }
  }, [rounds])

  const findings = findingsBesides([])
  const count = findings.filter(({ kind }) => kind !== 'usual').length
  useEffect(() => {
    if (count > 0 || rounds > 0) {
      requestAnimationFrame(() => {
        if (focusIsLost()) {
          heading.current?.focus({ preventScroll: true })
        }
      })
    }
  }, [count, rounds])

  if (failed.length > 0) {
    const skip = () => {
      setFailed([])
      setRounds((times) => times + 1)
    }
    return <LoadRetryNotice text={`${failed.join('、')}沒載入，還沒檢查有沒有漏，所以還沒送出。`} onRetry={() => void work.run(load)} skipLabel="不檢查，照樣傳" onSkip={skip} />
  }
  if (rounds === 0) {
    return null
  }

  function saveAndCount(known: string[], thenSend: boolean) {
    return work.run(async () => {
      if (await onSave()) {
        sendsWhenClear.current = thenSend
        setSeen(known)
        await load()
      }
    })
  }

  function press() {
    if (dirty) {
      void saveAndCount([...seen, ...findings.flatMap(({ keys }) => keys)], true)
    } else {
      send()
    }
  }

  function recall(keys: string[]) {
    setForgotten((current) => current.filter((key) => !keys.includes(key)))
  }

  async function forget(keys: string[], about: string) {
    setForgotten([...forgotten, ...keys])
    setDone(null)
    if (!(await missing.mark({ keys }, true))) {
      recall(keys)
      return
    }
    setDone({
      text: `這案不會再提：${about}`,
      undo: async () => {
        recall(keys)
        await missing.mark({ keys }, false)
      },
    })
  }

  async function planNeed(id: number) {
    try {
      const { needs } = await needsApi.setStatus(id, { status: 'planned', reason: '' })
      setLoaded((current) => current && { ...current, needs })
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  async function changeInstallments(changes: InstallmentTermsChange[], next: Omit<Done, 'warning'> | null) {
    try {
      const payments = await cashGapApi.changeInstallmentTerms(caseId, { changes })
      const amounts = payments.milestones.map(({ amount }) => amount)
      props.onInstallments(payments)
      setDone(next && { ...next, warning: termsMismatchWarning(quote.terms, amounts, amounts.reduce((sum, amount) => sum + amount, 0)) })
      setError('')
    } catch (failure) {
      setError(errorMessage(failure))
    }
    try {
      const gap = await cashGapApi.caseCashGap(caseId)
      setLoaded((current) => current && { ...current, gap })
    } catch (failure) {
      setError(errorMessage(failure))
    }
  }

  function applyGap(suggestion: CashGapSuggestion) {
    void work.run(() => changeInstallments(suggestion.changes, { text: `分期改好了：${suggestionText(suggestion)}`, undo: () => changeInstallments(undone(suggestion), null) }))
  }

  function undo({ undo: revert }: Done) {
    setDone(null)
    void work.run(revert)
  }

  function rowOf(finding: Finding) {
    const row = finding.keys.join()
    const forgetAs = (about: string) => () => void work.run(() => forget(finding.keys, about))
    switch (finding.kind) {
      case 'studio':
        return (
          <CheckRow
            key={row}
            title={finding.gaps.join('')}
            about="工作室資料"
            actions={
              <>
                <Link className="button button--secondary button--small" to={studioLink(window.location.pathname + window.location.search + window.location.hash, studioGate.kind)}>
                  填工作室資料
                </Link>
                <button type="button" className="button button--quiet button--small" onClick={() => { studioGate.dismiss(); setForgotten([...forgotten, 'studio']) }}>
                  先不填
                </button>
              </>
            }
          />
        )
      case 'needs':
        return (
          <CheckRow
            key={row}
            title={`業主「一定要」的需求，還有 ${finding.open.length} 項沒處理。先確認這份報價有沒有做到：`}
            about="需求清單"
            actions={
              <Link className="button button--quiet button--small" to={needsPath(caseId, 'quotes')}>
                去需求清單
              </Link>
            }
          >
            <OpenNeedRows open={finding.open} onPlan={planNeed} />
          </CheckRow>
        )
      case 'list':
        return <ListRow key={row} finding={finding} caseId={caseId} quoteId={quote.id} busy={work.busy} onAdd={() => setAdding(finding)} onForget={forgetAs(finding.list.name)} />
      case 'changed':
        return (
          <CheckRow
            key={row}
            title={`${finding.list.name}改過了，報價還是原本的數量`}
            about={finding.list.name}
            actions={
              <>
                <button type="button" className="button button--secondary button--small" aria-label={`照${finding.list.name}更新報價`} onClick={() => props.onItems(applyChanges(finding.list, drafts, finding.changes))}>
                  更新報價
                </button>
                <button type="button" className="button button--quiet button--small" onClick={() => props.onItems(keepQuoted(finding.list, drafts, finding.changes))}>
                  維持報價數量
                </button>
              </>
            }
          >
            <ul className="quote-check__lines">
              {finding.changes.map((change) => (
                <li key={change.key}>{finding.list.changeText(change)}</li>
              ))}
            </ul>
            {finding.changes.some(({ now }) => now === 0) && <p className="hint">按「更新報價」會拿掉表上沒有的項目。</p>}
          </CheckRow>
        )
      case 'selections':
        return (
          <CheckRow key={row} title={`選定的材料有 ${finding.picks.length} 項價差沒進報價，點開放進去：`} about="選材價差" onForget={forgetAs('選材價差')} busy={work.busy}>
            <ul className="quote-check__lines">
              {finding.picks.map(({ id, title, amount }) => (
                <li key={id}>
                  <Link to={optionsPath(caseId, id)}>
                    {title}　{signedMoney(amount)}
                  </Link>
                </li>
              ))}
            </ul>
          </CheckRow>
        )
      case 'exclusions':
        return (
          <CheckRow
            key={row}
            title={finding.conflicts.map(({ exclusion, item }) => `「不含這些」寫了「${exclusion}」，報價裡卻有「${item}」`).join('；')}
            about="不含這些"
            actions={
              <button type="button" className="button button--secondary button--small" onClick={props.onFixWording}>
                回去改
              </button>
            }
          />
        )
      case 'leftOut':
        return (
          <CheckRow
            key={row}
            title="試算時沒放進報價的，業主會在「不含這些」看到："
            about="不含這些"
            actions={
              <>
                <button type="button" className="button button--secondary button--small" onClick={props.onConfirmWording}>
                  這樣寫
                </button>
                <button type="button" className="button button--quiet button--small" onClick={props.onFixWording}>
                  回去改
                </button>
              </>
            }
          >
            <ul className="quote-check__lines">
              {finding.lines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </CheckRow>
        )
      case 'estimate': {
        const { over, range, version, seenByClient } = finding.comparison
        return (
          <CheckRow
            key={row}
            title={`這份報價比第 ${version} 版概算的最高 ${unbrokenMoney(range.high)} 還多 ${unbrokenMoney(over)}${seenByClient ? '，業主看過那份概算' : ''}。`}
            about="比概算高"
            onForget={forgetAs('比概算高')}
            busy={work.busy}
            actions={
              <button type="button" className="button button--secondary button--small" onClick={props.onSeeEstimate}>
                回去看差在哪
              </button>
            }
          >
            <p className="hint">{props.explained ? '照樣傳的話，LINE 訊息會先寫好差多少，可以再改。' : '傳之前先想好怎麼說明，或調整項目。'}</p>
          </CheckRow>
        )
      }
      case 'credit':
        return (
          <CheckRow
            key={row}
            title={`委託單約定可折抵設計費 ${unbrokenMoney(finding.agreed)}，這份報價還沒折抵。照樣傳的話，業主頁會註明還沒折抵。`}
            about="設計費折抵"
            onForget={forgetAs('設計費折抵')}
            busy={work.busy}
            actions={
              <button type="button" className="button button--secondary button--small" onClick={props.onCredit}>
                折抵設計費
              </button>
            }
          />
        )
      case 'units':
        return (
          <CheckRow key={row} title={`${finding.matches.length} 項還是預設單位「式」，項目庫有對應的單位與單價`} about="預設單位" onForget={forgetAs('預設單位')} busy={work.busy}>
            <DefaultUnitRows matches={finding.matches} onApply={props.onUnit} />
          </CheckRow>
        )
      case 'milestones':
        return (
          <CheckRow
            key={row}
            title="還沒設付款分期，業主看不到分幾期"
            about="付款分期"
            onForget={forgetAs('付款分期')}
            busy={work.busy}
            actions={
              <button type="button" className="button button--secondary button--small" onClick={props.onSetMilestones}>
                先設分期
              </button>
            }
          />
        )
      case 'cash':
        return <CashRow key={row} finding={finding} stale={dirty} busy={work.busy} onApply={applyGap} onRecount={() => void saveAndCount([], false)} onForget={forgetAs('分期要先墊錢')} />
      case 'usual':
        return (
          <CheckRow
            key={row}
            title={finding.title}
            about={finding.title}
            actions={
              <button type="button" className="button button--quiet button--small" onClick={missing.open}>
                看一下
              </button>
            }
          />
        )
    }
  }

  return (
    <section className="notice notice--warning stack quote-check" role="alert" aria-atomic="false" aria-label="傳之前對一次" aria-busy={work.busy}>
      <h2 ref={heading} tabIndex={-1} className="quote-check__title">
        {count > 0 ? `傳之前對一次，有 ${count} 件` : '都對好了'}
      </h2>
      {count > 0 && <ul className="quote-check__list">{findings.map(rowOf)}</ul>}
      {findings.some((finding) => finding.kind === 'list' && finding.undecided.length > 0) && (
        <Link className="button button--quiet button--small" to={backToQuote(finalPath(caseId), quote.id)}>
          看整案還有什麼沒定 ›
        </Link>
      )}
      {done && (
        <div className="notice notice--action quote-check__done" role="status">
          <span>
            {done.text}
            {done.warning && <span className="quote-check__warning">{done.warning}</span>}
          </span>
          <button type="button" className="button button--quiet button--small" disabled={work.busy} onClick={() => undo(done)}>
            復原
          </button>
        </div>
      )}
      <ErrorText message={error || missing.error} />
      <button type="button" className={`button button--block ${count > 0 ? 'button--secondary' : 'button--primary'}`} disabled={work.busy} onClick={press}>
        {count > 0 ? '照樣傳' : '傳給業主'}
      </button>
      {adding && (
        <ListItemsSheet
          list={adding.list}
          listed={{ ...adding.listed, counts: adding.missing }}
          items={drafts}
          onApply={(items) => {
            props.onItems(items)
            setAdding(null)
          }}
          onClose={() => setAdding(null)}
        />
      )}
    </section>
  )
}

export default QuoteSendCheck
