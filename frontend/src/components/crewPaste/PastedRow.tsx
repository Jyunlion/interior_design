import { useState } from 'react'
import type { CrewQuoteRow, PriceKind } from '../../lib/crewQuoteText.ts'
import { formatMoney, formatQuantity, halfWidth, parseMoney, parseQuantity } from '../../lib/format.ts'
import { clientExclusionOf, leftOut, likelyTarget, newItem, rowText, statedTotalProblem, type CostedTarget, type PriceTarget, type RowChoices, type RowIssue } from '../../lib/pastedCrewQuote.ts'
import { lineTitle, quantityText } from '../../lib/workOrderText.ts'
import MoneyField from '../MoneyField.tsx'
import Segmented, { type Choice } from '../Segmented.tsx'
import SplitRow from './SplitRow.tsx'

type Props = {
  row: CrewQuoteRow
  issue: RowIssue
  targets: PriceTarget[]
  choices: RowChoices
  costed: CostedTarget | undefined
  place: string
  onChange: (fields: Partial<CrewQuoteRow>) => void
  onChoose: (choice: string) => void
  onSplit: (text: string) => void
  tellsClient?: boolean
  onTellClient?: (tell: boolean) => void
}

function kindChoices(row: CrewQuoteRow, quantity: string): Choice<PriceKind>[] {
  const price = formatMoney(row.price ?? 0)
  return [
    { value: 'unit', label: `每${row.unit || '單位'} ${price}` },
    { value: 'total', label: `${quantity || '這項'}共 ${price}` },
  ]
}

function RowFields({ row, onChange }: Pick<Props, 'row' | 'onChange'>) {
  const [quantity, setQuantity] = useState(row.quantityMilli === null ? '' : formatQuantity(row.quantityMilli))
  const [price, setPrice] = useState(row.price === null ? '' : String(row.price))
  return (
    <>
      <label className="field">
        <span>項目</span>
        <input className="input" value={row.name} maxLength={200} onChange={(event) => onChange({ name: event.target.value })} />
      </label>
      <div className="pasted-row__grid">
        <label className="field">
          <span>數量</span>
          <input
            className="input"
            inputMode="decimal"
            value={quantity}
            onChange={(event) => {
              const milli = parseQuantity(halfWidth(event.target.value))
              setQuantity(event.target.value)
              onChange({ quantityMilli: milli && milli > 0 ? milli : null, statedTotal: null })
            }}
          />
        </label>
        <label className="field">
          <span>單位</span>
          <input className="input" value={row.unit} maxLength={20} onChange={(event) => onChange({ unit: event.target.value })} />
        </label>
        <MoneyField
          label="價錢"
          value={price}
          placeholder="元"
          onChange={(text) => {
            const amount = parseMoney(text)
            setPrice(text)
            onChange({ price: amount && amount > 0 ? amount : null, statedTotal: null, later: '', declined: false })
          }}
        />
      </div>
    </>
  )
}

function PastedRow({ row, issue, targets, choices, costed, place, onChange, onChoose, onSplit, tellsClient = false, onTellClient }: Props) {
  const [editing, setEditing] = useState(false)
  const [splitting, setSplitting] = useState(false)
  const forClient = onTellClient ? clientExclusionOf(row) : ''
  const choice = choices[row.id] ?? ''
  const out = choice === leftOut
  const open = !out && (editing || issue === 'unread' || issue === 'name' || issue === 'price')
  const onlyRemark = out && row.price === null && row.later !== ''
  const target = targets.find(({ key }) => key === choice)
  const likely = issue === 'place' ? likelyTarget(row, targets, choices) : null
  const quantity = row.quantityMilli === null ? (target ? quantityText(target.quantityMilli, target.unit) : '') : `${formatQuantity(row.quantityMilli)} ${row.unit}`.trim()
  const canAskKind = row.price !== null && row.quantityMilli !== 1000
  const differs = target && costed && row.price !== null && costed.rows.length === 1 && costed.cost.quantityMilli !== target.quantityMilli
  const name = row.name || row.source
  const notes = [statedTotalProblem(row), differs ? `師傅算 ${quantityText(costed.cost.quantityMilli, target.unit)}，${place}是 ${quantityText(target.quantityMilli, target.unit)}` : '', out ? '' : (costed?.cost.note ?? '')].filter(Boolean)
  return (
    <li className={`pasted-row${issue ? ' pasted-row--ask' : ''}${out && !onlyRemark ? ' pasted-row--out' : ''}`} data-row={row.id}>
      <div className="pasted-row__head">
        <p>
          <strong>{name}</strong>
          <span className="muted">{rowText(row)}</span>
        </p>
        {!open && (
          <button type="button" className="button button--quiet button--small" aria-label={out ? `放回來：${name}` : `改${name}`} onClick={() => (out ? onChoose('') : setEditing(true))}>
            {out ? '放回來' : '改'}
          </button>
        )}
      </div>
      {row.problem && !out && (
        <p className="text-warning">
          {row.problem}。師傅寫：「{row.source}」
        </p>
      )}
      {splitting && !out && <SplitRow row={row} name={name} onSplit={onSplit} onClose={() => setSplitting(false)} />}
      {open && !splitting && (
        <button type="button" className={`button button--small ${row.pieces.length > 1 ? 'button--primary' : 'button--quiet'} pasted-row__split`} aria-label={`拆開：${name}`} onClick={() => setSplitting(true)}>
          {row.pieces.length > 1 ? `像 ${row.pieces.length} 項，拆開` : '這行有好幾項，拆開'}
        </button>
      )}
      {open && !splitting && (
        <RowFields
          row={row}
          onChange={(fields) => {
            setEditing(true)
            onChange(fields)
          }}
        />
      )}
      {!out && !splitting && canAskKind && (open || issue === 'kind') && (
        <>
          {issue === 'kind' && <p className="text-warning">師傅沒寫清楚，這是單價還是整項的錢？</p>}
          <Segmented label={`${name}的價錢是`} choices={kindChoices(row, quantity)} value={row.kind === 'unsure' ? null : row.kind} onChoose={(kind) => onChange({ kind })} />
        </>
      )}
      {!out && !splitting && row.problem && row.name.trim() && (
        <button type="button" className="button button--secondary button--small" aria-label={`這樣對了：${name}`} onClick={() => onChange({ problem: '' })}>
          這樣對了
        </button>
      )}
      {likely && (
        <button type="button" className="button button--secondary button--small" onClick={() => onChoose(likely.key)}>
          就是「{lineTitle(likely)}」
        </button>
      )}
      {!out && !row.problem && (open || issue === 'place') ? (
        <select className="input" aria-label={`${name}是${place}的哪一項`} value={choice} onChange={(event) => onChoose(event.target.value)}>
          <option value="" disabled>
            {place}裡沒有同名的，是哪一項？
          </option>
          {targets.map((each) => (
            <option key={each.key} value={each.key}>
              {lineTitle(each)}（{quantityText(each.quantityMilli, each.unit)}）
            </option>
          ))}
          <option value={newItem}>＋ 加進{place}當新項目</option>
          <option value={leftOut}>這行不要</option>
        </select>
      ) : (
        !out && !row.problem && choice && <p className="pasted-row__place muted">{target ? `→ ${lineTitle(target)}` : `→ 加進${place}當新項目`}</p>
      )}
      {onlyRemark && <p className="pasted-row__place muted">→ 寫進這份報價的備註</p>}
      {forClient && (
        <label className="checkbox">
          <input type="checkbox" checked={tellsClient} onChange={(event) => onTellClient?.(event.target.checked)} />
          <span>
            也寫進給業主的「不含這些」：{forClient}
            {target && <span className="hint"> 報價裡已經有{lineTitle(target)}，兩邊會寫得不一樣。</span>}
          </span>
        </label>
      )}
      {notes.map((note) => (
        <p key={note} className={note.startsWith('算起來') ? 'text-warning' : 'muted'}>
          {note}
        </p>
      ))}
      {editing && !issue && !splitting && (
        <button type="button" className="button button--quiet button--small pasted-row__done" aria-label={`改好了：${name}`} onClick={() => setEditing(false)}>
          改好了
        </button>
      )}
    </li>
  )
}

export default PastedRow
