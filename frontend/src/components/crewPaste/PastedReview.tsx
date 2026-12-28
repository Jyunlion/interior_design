import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { emptyRow, readSplitRow, type CrewQuoteRow, type CrewQuoteText, type OtherLine, type PriceKind } from '../../lib/crewQuoteText.ts'
import { formatMoney } from '../../lib/format.ts'
import { checkTotal, clientExclusionOf, costedTargets, coveredAtFirst, leftOut, matchRows, newItem, rowIssue, usualBasis, withoutSource, type PastedCrew, type PastedDecision, type PriceTarget, type PricingBasis, type RowChoices } from '../../lib/pastedCrewQuote.ts'
import { revealField, revealHeading } from '../../lib/reveal.ts'
import { lineTitle } from '../../lib/workOrderText.ts'
import Segmented from '../Segmented.tsx'
import PastedRow from './PastedRow.tsx'

type Props = {
  read: CrewQuoteText
  source: string
  trade: string
  crew: PastedCrew
  targets: PriceTarget[]
  place: string
  children?: ReactNode
  actions: { label: string; bring: boolean }[]
  tellsClient: boolean
  busy: boolean
  onBack: () => void
  onSave: (decision: PastedDecision, bring: boolean) => void
}

const materialChoices = [
  { value: true, label: '含料' },
  { value: false, label: '不含料' },
]

function PastedReview({ read, source, trade, crew, targets, place, children, actions, tellsClient, busy, onBack, onSave }: Props) {
  const [rows, setRows] = useState(read.rows)
  const [others, setOthers] = useState(read.others)
  const [choices, setChoices] = useState<RowChoices>(() => matchRows(read.rows, targets))
  const [pickedBasis, setPickedBasis] = useState<PricingBasis | null>(null)
  const [pickedCover, setPickedCover] = useState<string[] | null>(null)
  const [withMaterials, setWithMaterials] = useState(read.withMaterials)
  const [remark, setRemark] = useState(read.remark)
  const [told, setTold] = useState<number[]>([])
  const heading = useRef<HTMLHeadingElement>(null)
  const body = useRef<HTMLDivElement>(null)

  useEffect(() => revealHeading(heading.current), [])

  const costed = useMemo(() => costedTargets(rows, targets, choices), [rows, targets, choices])
  const issues = rows.map((row) => ({ row, issue: rowIssue(row, costed, choices) })).filter(({ issue }) => issue !== '')
  const kept = rows.filter(({ id }) => choices[id] !== leftOut)
  const check = checkTotal(read, kept)
  const basis = pickedBasis ?? usualBasis(check)
  const covered = pickedCover ?? coveredAtFirst(costed, source)
  const unplaced = issues.filter(({ issue }) => issue === 'place')
  const unclear = issues.filter(({ issue }) => issue === 'kind')
  const nothing = basis === 'lines' ? !costed.some(({ rows: own, cost }) => own.length > 0 && cost.unitPrice > 0) : covered.length === 0
  const missing = issues.length > 0 ? `還有 ${issues.length} 項要確認` : withMaterials === null ? '還缺：含不含料' : nothing ? '還沒有價錢可以帶' : ''

  const changeRow = (id: number, fields: Partial<CrewQuoteRow>) => setRows((current) => current.map((row) => (row.id === id ? { ...row, ...fields } : row)))
  const settle = (kind: PriceKind) => setRows((current) => current.map((row) => (unclear.some(({ row: each }) => each.id === row.id) ? { ...row, kind } : row)))
  const allNew = () => setChoices((current) => ({ ...current, ...Object.fromEntries(unplaced.map(({ row }) => [row.id, newItem])) }))

  function addAsRow(line: OtherLine) {
    setOthers((current) => current.filter(({ id }) => id !== line.id))
    setRows((current) => [...current, { id: line.id, source: line.text, name: line.text, ...emptyRow, problem: '請填數量和價錢' }].sort((a, b) => a.id - b.id))
    setChoices((current) => ({ ...current, [line.id]: '' }))
  }

  function split(row: CrewQuoteRow, text: string) {
    const nextId = Math.min(Math.floor(row.id) + 1, ...rows.map(({ id }) => id).filter((id) => id > row.id))
    const { rows: added, remarks } = readSplitRow(row, text, nextId)
    const { [row.id]: _, ...rest } = choices
    setRows((current) => current.flatMap((each) => (each.id === row.id ? added : [each])))
    setChoices({ ...rest, ...matchRows(added, targets, rest) })
    setRemark((current) => withoutSource(current, row.source, remarks))
    requestAnimationFrame(() => revealField(body.current?.querySelector<HTMLElement>(`[data-row="${added[0]?.id}"] :is(button, input, select)`)))
  }

  function goToMissing() {
    const selector = issues.length > 0 ? `[data-row="${issues[0].row.id}"] :is(.segmented__option, input, select, .button--secondary)` : '.pasted-materials button'
    revealField(body.current?.querySelector<HTMLElement>(selector))
  }

  function save(bring: boolean) {
    onSave({ trade, crew, read: { ...read, remark }, source, costed, basis, lumpSum: check.crewTotal ?? 0, covered, withMaterials, clientExclusions: rows.filter(({ id }) => told.includes(id)).map(clientExclusionOf).filter(Boolean) }, bring)
  }

  const [first] = rows
  return (
    <div ref={body} className="stack pasted-review">
      <div className="pasted-review__title">
        <h3 ref={heading} tabIndex={-1} className="section-title">
          {rows.length > 0 ? `${crew.name}報了 ${rows.length} 項` : `${crew.name}報一個總價`}
        </h3>
        <button type="button" className="button button--quiet button--small" onClick={onBack}>
          改原文
        </button>
      </div>
      {children}
      {unclear.length > 1 && (
        <div className="notice notice--warning">
          <p>{unclear.length} 項沒寫清楚是單價還是整項的錢，像「{unclear[0].row.source}」。都是同一種的話：</p>
          <Segmented
            label="沒寫清楚的價錢都是"
            choices={[
              { value: 'unit', label: '都是單價' },
              { value: 'total', label: '都是整項的錢' },
            ]}
            value={null}
            onChoose={(kind) => settle(kind as PriceKind)}
          />
        </div>
      )}
      {unplaced.length > 1 && (
        <div className="notice notice--action">
          <span>
            {unplaced.length} 項在{place}裡找不到同名的
          </span>
          <button type="button" className="button button--secondary button--small" onClick={allNew}>
            都加成新項目
          </button>
        </div>
      )}
      {first && (
        <ul className="pasted-rows">
          {rows.map((row) => (
            <PastedRow
              key={row.id}
              row={row}
              issue={rowIssue(row, costed, choices)}
              targets={targets}
              choices={choices}
              costed={costed.find(({ rows: own }) => own.includes(row))}
              place={place}
              onChange={(fields) => changeRow(row.id, fields)}
              onChoose={(choice) => setChoices((current) => ({ ...current, [row.id]: choice }))}
              onSplit={(text) => split(row, text)}
              tellsClient={told.includes(row.id)}
              onTellClient={tellsClient ? (tell) => setTold((current) => (tell ? [...current, row.id] : current.filter((id) => id !== row.id))) : undefined}
            />
          ))}
        </ul>
      )}
      {check.text && <p className={check.explained ? 'notice' : 'notice notice--warning'}>{check.text}</p>}
      {check.crewTotal !== null && check.sum > 0 && check.sum !== check.crewTotal && (
        <Segmented
          label="用哪個價錢"
          choices={[
            { value: 'lines', label: `照各項 ${formatMoney(check.sum)}` },
            { value: 'total', label: `${check.label} ${formatMoney(check.crewTotal)}` },
          ]}
          value={basis}
          onChoose={(next) => setPickedBasis(next as PricingBasis)}
        />
      )}
      {basis === 'total' && check.crewTotal !== null && (
        <fieldset className="crew-price-choices">
          <legend>
            {read.total === null ? check.label : '總價'} {formatMoney(check.crewTotal)} 包含哪些（{covered.length}）
          </legend>
          {costed.map(({ target }) => (
            <label key={target.key} className="checkbox">
              <input type="checkbox" checked={covered.includes(target.key)} onChange={(event) => setPickedCover(event.target.checked ? [...covered, target.key] : covered.filter((key) => key !== target.key))} />
              <span>{lineTitle(target)}</span>
            </label>
          ))}
          {costed.length === 0 && <p className="hint">{place}還沒有{trade}的項目，請先加項目，或回去在原文補上做哪些。</p>}
        </fieldset>
      )}
      <div className="pasted-materials">
        <Segmented label="有沒有含料" choices={materialChoices} value={withMaterials} onChoose={setWithMaterials} />
      </div>
      {others.length > 0 && (
        <details className="pasted-source">
          <summary>沒有當成項目的 {others.length} 行</summary>
          <ul>
            {others.map((line) => (
              <li key={line.id}>
                <span>{line.text}</span>
                <button type="button" className="button button--quiet button--small" aria-label={`當成項目：${line.text}`} onClick={() => addAsRow(line)}>
                  當成項目
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
      <div className={`button-row${actions.length > 1 || missing ? ' button-row--split' : ''}`}>
        {missing ? (
          <button type="button" className="button button--primary" onClick={goToMissing}>
            {missing}
          </button>
        ) : (
          actions.map(({ label, bring }) => (
            <button key={label} type="button" className={`button ${bring ? 'button--primary' : 'button--secondary'}`} disabled={busy} onClick={() => save(bring)}>
              {label}
            </button>
          ))
        )}
      </div>
    </div>
  )
}

export default PastedReview
