import { useEffect, useMemo, useState } from 'react'
import type { Measurement, QuoteSource } from '../api/types.ts'
import { formatMoney, formatNearDate, unbrokenMoney } from '../lib/format.ts'
import { groupItems } from '../lib/itemGroups.ts'
import { isUntouchedBlank, type DraftItem } from '../lib/items.ts'
import { areaNote, convertedCount, convertPast, loadedPast, mostSimilarFirst, pastSummary, type LoadedPast, type PastLine } from '../lib/pastQuote.ts'
import { useDialogKeys } from '../lib/useDialogKeys.ts'
import CaseAreaAsk from './CaseAreaAsk.tsx'
import ErrorText from './ErrorText.tsx'
import PastQuoteRow from './PastQuoteRow.tsx'
import PickLines from './PickLines.tsx'
import '../styles/add-items.css'
import '../styles/past-quote.css'
import { quotesApi } from '../api/quotes.ts'
import { errorMessage } from '../api/request.ts'

type Props = {
  caseId: number
  known: QuoteSource[] | null
  startWith: QuoteSource | null
  items: DraftItem[]
  areaPing: number | null
  spaces: Measurement[]
  onAreaPing?: (areaPing: number) => Promise<void>
  onAdd: (items: DraftItem[], caseName: string, converted: number) => void
  onClose: () => void
}

type Opened = { source: QuoteSource; withChanges: boolean }

const scopes = [
  { withChanges: true, label: '含變更單' },
  { withChanges: false, label: '原始報價' },
]

function opening(source: QuoteSource): Opened {
  return { source, withChanges: source.approvedChangeOrders > 0 }
}

function convertedText({ old, item, convertedBy }: PastLine): string {
  return `${convertedBy === 'measured' ? '照丈量' : '照坪數換算'} ${old.quantity} → ${item.quantity} ${item.unit}`
}

function PastQuoteSheet({ caseId, known, startWith, items, areaPing, spaces, onAreaPing, onAdd, onClose }: Props) {
  const [sources, setSources] = useState<QuoteSource[] | null>(known)
  const [opened, setOpened] = useState<Opened | null>(startWith && opening(startWith))
  const [past, setPast] = useState<LoadedPast | null>(null)
  const [picked, setPicked] = useState<string[]>([])
  const [reverted, setReverted] = useState<string[]>([])
  const [error, setError] = useState('')
  const sheet = useDialogKeys<HTMLDivElement>({ Escape: onClose })
  const [startsWhole] = useState(() => items.every(isUntouchedBlank))
  const lines = useMemo(() => (past ? convertPast(past, areaPing ?? 0, spaces) : []), [past, areaPing, spaces])
  const byKey = new Map(lines.map((line) => [line.old.key, line]))
  const shown = lines.map(({ old, item }) => (reverted.includes(old.key) ? old : item))
  const added = shown.filter(({ key }) => picked.includes(key))
  const changeKeys = lines.filter(({ fromChange }) => fromChange).map(({ old }) => old.key)
  const changesPicked = changeKeys.some((key) => picked.includes(key))
  const note = past ? areaNote(past.areaPing, areaPing) : ''

  useEffect(() => {
    if (known) {
      return
    }
    quotesApi
      .listQuoteSources(caseId)
      .then(setSources)
      .catch((failure) => setError(errorMessage(failure)))
  }, [caseId, known])

  useEffect(() => {
    if (!opened) {
      return
    }
    let active = true
    quotesApi
      .getPastQuote(caseId, opened.source.quoteId, opened.withChanges)
      .then((loaded) => {
        if (active) {
          const next = loadedPast(loaded)
          setPast(next)
          setPicked(startsWhole ? next.rows.map(({ old }) => old.key) : [])
          setReverted([])
          setError('')
        }
      })
      .catch((failure) => active && setError(errorMessage(failure)))
    return () => {
      active = false
    }
  }, [caseId, opened, startsWhole])

  function show(next: Opened | null) {
    setOpened(next)
    setPast(null)
    setError('')
  }

  function toggle(keys: string[], on: boolean) {
    setPicked((current) => (on ? [...new Set([...current, ...keys])] : current.filter((key) => !keys.includes(key))))
  }

  function revert(key: string, back: boolean) {
    setReverted((current) => (back ? [...current, key] : current.filter((other) => other !== key)))
  }

  function add() {
    if (opened) {
      onAdd(added, opened.source.caseName, convertedCount(lines.filter(({ old }) => picked.includes(old.key)), reverted))
    }
  }

  function conversion(item: DraftItem) {
    const line = byKey.get(item.key)
    if (!line?.convertedBy) {
      return null
    }
    const back = reverted.includes(item.key)
    return (
      <div className={back ? 'past-line' : 'past-line past-line--converted'}>
        <span>{back ? `照舊案的 ${line.old.quantity} ${line.old.unit}` : convertedText(line)}</span>
        <button type="button" className="button button--quiet button--small" aria-label={`${item.name}${back ? `換算成 ${line.item.quantity}` : `改回 ${line.old.quantity}`} ${item.unit}`} onClick={() => revert(item.key, !back)}>
          {back ? `換算成 ${line.item.quantity}` : `改回 ${line.old.quantity}`}
        </button>
      </div>
    )
  }

  function lineNote(item: DraftItem): string {
    const line = byKey.get(item.key)
    const old = line?.oldUnitPrice ?? 0
    return [line?.fromChange ? '變更單加的' : '', old > 0 ? `單價 ${formatMoney(old)} → ${formatMoney(Number(item.unitPrice))}（項目庫較新）` : '', line?.loweredPrice ? `那次只降給那位客人 ${unbrokenMoney(line.loweredPrice)}，帶平常價 ${unbrokenMoney(Number(item.unitPrice))}` : ''].filter(Boolean).join('・')
  }

  return (
    <>
      <button type="button" className="sheet-backdrop" aria-label="關閉過去的案件" onClick={onClose} />
      <div ref={sheet} className="sheet measured-sheet" role="dialog" aria-modal="true" aria-label="從過去的案件加入" tabIndex={-1}>
        <div className="sheet__header sheet__header--title">
          <h2 className="sheet__title">{opened ? opened.source.caseName : '從過去的案件加入'}</h2>
          <button type="button" className="button button--secondary" onClick={opened ? () => show(null) : onClose}>
            {opened ? '換一個案件' : '關閉'}
          </button>
        </div>
        <ErrorText message={error} />
        {(opened ? !past : !sources) && !error && <p className="muted">載入中…</p>}
        {!opened && sources && (
          <ul className="group">
            {mostSimilarFirst(sources).map((source) => (
              <li key={source.quoteId}>
                <PastQuoteRow source={source} onOpen={() => show(opening(source))} />
              </li>
            ))}
          </ul>
        )}
        {opened && opened.source.approvedChangeOrders > 0 && (
          <div className="segmented measured-sheet__mode" role="group" aria-label="帶哪一份">
            {scopes.map(({ withChanges, label }) => (
              <button
                key={label}
                type="button"
                className={`segmented__option${opened.withChanges === withChanges ? ' segmented__option--active' : ''}`}
                aria-pressed={opened.withChanges === withChanges}
                onClick={() => show({ ...opened, withChanges })}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        {opened && past && (
          <>
            <div className="past-summary">
              {past.areaPing > 0 && areaPing !== null && areaPing > 0 && (
                <p className="past-summary__area">
                  舊案 {past.areaPing} 坪 → 這次 <strong>{areaPing} 坪</strong>
                </p>
              )}
              {note && <p>{note}</p>}
              {areaPing === 0 && past.areaPing > 0 && onAreaPing && <CaseAreaAsk spaces={spaces} onSave={onAreaPing} />}
              <p>{pastSummary(lines, reverted)}。</p>
              <p className="muted">{formatNearDate(past.quotedAt)} 的報價。備註、空間和業主挑的款式不會帶過來。</p>
              {changeKeys.length > 0 && (
                <p className="past-summary__changes">
                  <span>其中 {changeKeys.length} 項是變更單加的，名稱可能寫著「追加」。</span>
                  <button type="button" className="button button--secondary button--small" onClick={() => toggle(changeKeys, !changesPicked)}>
                    {changesPicked ? '不帶' : '帶入'}這 {changeKeys.length} 項
                  </button>
                </p>
              )}
            </div>
            {groupItems(shown).map((group) => (
              <PickLines key={group.section} title={group.section} lines={group.items} items={items} picked={picked} onToggle={toggle} note={lineNote} below={conversion} />
            ))}
            <div className="measured-sheet__footer">
              <button type="button" className="button button--primary button--block" disabled={added.length === 0} onClick={add}>
                {added.length === 0 ? '先勾選要加入的項目' : startsWhole && added.length === lines.length ? `整份帶入 ${added.length} 項` : `加入 ${added.length} 項`}
              </button>
            </div>
          </>
        )}
      </div>
    </>
  )
}

export default PastQuoteSheet
