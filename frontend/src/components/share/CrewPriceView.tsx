import { useRef, useState } from 'react'
import type { CrewPriceLine, CrewPriceMode, CrewPriceSheet, ShareView } from '../../api/types.ts'
import { blankPrices, crewPriceForm, type CrewPriceForm, crewPriceProblem, crewPriceReply } from '../../lib/crewPriceForm.ts'
import { formatShortDateTime, lineAmount, parseMoney, todayInTaipei } from '../../lib/format.ts'
import { crewGreeting } from '../../lib/greeting.ts'
import { revealField, revealMessage } from '../../lib/reveal.ts'
import { useReloadWhenChanged, useSeenContent } from '../../lib/sharedPage.ts'
import ErrorText from '../ErrorText.tsx'
import Money from '../Money.tsx'
import MoneyField from '../MoneyField.tsx'
import '../../styles/crew-price-share.css'
import { crewShareApi } from '../../api/crewShare.ts'
import { errorMessage } from '../../api/request.ts'
import { lineTitle, quantityText } from '../../lib/workOrderText.ts'

type Props = { token: string; sheet: CrewPriceSheet; onUpdated: (view: ShareView) => void }

const modes: { value: CrewPriceMode; label: string }[] = [
  { value: 'unit', label: '每項報單價' },
  { value: 'lump', label: '報一個總價' },
]

type LineProps = { line: CrewPriceLine; form: CrewPriceForm; onPrice: (text: string) => void; onDecline: () => void }

function PriceLine({ line, form, onPrice, onDecline }: LineProps) {
  const declined = form.declined.includes(line.id)
  const amount = lineAmount(line.quantityMilli, parseMoney(form.prices[line.id] ?? '') ?? 0)
  const material = line.material ?? ''
  const askedMaterial = line.askedMaterial ?? ''
  const changed = line.quantityMilli !== line.askedQuantityMilli || line.unit !== line.askedUnit
  return (
    <li className="crew-price-line" data-line={line.id}>
      <p className="crew-price-line__name">
        <strong>{lineTitle(line)}</strong>
        <span className="crew-price-line__quantity">{quantityText(line.quantityMilli, line.unit)}</span>
      </p>
      {line.spec && <p className="muted">{line.spec}</p>}
      {material && (
        <p>
          <strong>業主選了</strong> {material}
        </p>
      )}
      {material !== askedMaterial && (
        <p className="notice notice--warning">
          材料改了：原本 {askedMaterial || '沒寫'}，現在 {material || '還沒選定'}。請看單價要不要改
        </p>
      )}
      {changed && (
        <p className="notice notice--warning">
          數量改了：原本 {quantityText(line.askedQuantityMilli, line.askedUnit)}，現在 {quantityText(line.quantityMilli, line.unit)}
          {line.unit !== line.askedUnit && '。單位不同，請重新填單價'}
        </p>
      )}
      {form.mode === 'unit' && !declined && (
        <MoneyField label={`單價（每${line.unit}）`} aria-label={`${lineTitle(line)}單價`} value={form.prices[line.id] ?? ''} placeholder="元" onChange={onPrice}>
          {amount > 0 && (
            <span className="crew-price-line__amount">
              小計 <Money amount={amount} />
            </span>
          )}
        </MoneyField>
      )}
      <label className="checkbox">
        <input type="checkbox" checked={declined} aria-label={`${lineTitle(line)}這項不做`} onChange={onDecline} />
        <span>這項不做</span>
      </label>
    </li>
  )
}

function CrewPriceView({ token, sheet, onUpdated }: Props) {
  const seen = useSeenContent()
  const reloadWhenChanged = useReloadWhenChanged()
  const [form, setForm] = useState(() => crewPriceForm(sheet))
  const [busy, setBusy] = useState(false)
  const [asking, setAsking] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const status = useRef<HTMLDivElement>(null)
  const lines = useRef<HTMLUListElement>(null)
  const blank = blankPrices(form, sheet.lines)
  const total = form.mode === 'lump' ? (parseMoney(form.lumpSum) ?? 0) : sheet.lines.reduce((sum, line) => sum + (form.declined.includes(line.id) ? 0 : lineAmount(line.quantityMilli, parseMoney(form.prices[line.id] ?? '') ?? 0)), 0)
  const allDeclined = form.declined.length === sheet.lines.length

  function change(fields: Partial<CrewPriceForm>) {
    setForm({ ...form, ...fields })
    setNotice('')
    setAsking(false)
  }

  function goToLine(id: number) {
    setAsking(false)
    revealField(lines.current?.querySelector<HTMLElement>(`[data-line="${id}"] input`))
  }

  async function send(submit: boolean) {
    const problem = crewPriceProblem(form, sheet.lines, submit)
    if (problem) {
      setError(problem.message)
      if (problem.lineId) {
        goToLine(problem.lineId)
      }
      return
    }
    if (submit && blank.length > 0 && !asking) {
      setError('')
      setAsking(true)
      return
    }
    setBusy(true)
    try {
      onUpdated(await crewShareApi.replyCrewPrice(token, crewPriceReply(form, sheet.lines, submit, seen)))
      setError('')
      setAsking(false)
      setNotice(submit ? '已送給設計師，謝謝。' : '已經存好，還沒送給設計師。下次打開同一個連結接著填。')
      requestAnimationFrame(() => revealMessage(status.current))
    } catch (failure) {
      setError((await reloadWhenChanged(failure)) ? '' : errorMessage(failure))
      setAsking(false)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="stack crew-price-sheet">
      <section className="card stack">
        <p>
          {crewGreeting(sheet.crewName)}，想請您報<strong>{sheet.trade}</strong>的價，<span className="crew-price-sheet__count">共 {sheet.lines.length} 項。</span>
        </p>
        {sheet.location && (
          <p>
            <strong>工地：</strong>
            {sheet.location}
          </p>
        )}
        {sheet.note && <p className="pre-wrap">{sheet.note}</p>}
      </section>
      <div ref={status} role="status">
        {notice ? (
          <p className="notice notice--done">{notice}</p>
        ) : sheet.unsent ? (
          <p className="notice notice--warning">下面是您上次存的，還沒送給設計師。</p>
        ) : null}
        {sheet.submittedAt && (
          <p className="notice">
            {formatShortDateTime(sheet.submittedAt)} 送出的報價，設計師{sheet.used ? '已經在用了' : '收到了'}。要改就直接改，再送一次{sheet.used && '，設計師會看到您改過'}。
          </p>
        )}
      </div>
      <div className="segmented" role="group" aria-label="怎麼報價">
        {modes.map(({ value, label }) => (
          <button key={value} type="button" className={`segmented__option${form.mode === value ? ' segmented__option--active' : ''}`} aria-pressed={form.mode === value} onClick={() => change({ mode: value })}>
            {label}
          </button>
        ))}
      </div>
      <ul ref={lines} className="crew-price-lines">
        {sheet.lines.map((line) => (
          <PriceLine
            key={line.id}
            line={line}
            form={form}
            onPrice={(text) => change({ prices: { ...form.prices, [line.id]: text } })}
            onDecline={() => change({ declined: form.declined.includes(line.id) ? form.declined.filter((id) => id !== line.id) : [...form.declined, line.id] })}
          />
        ))}
      </ul>
      <section className="card stack">
        {form.mode === 'lump' && !allDeclined && <MoneyField label="總價（有做的項目全部加起來）" value={form.lumpSum} placeholder="元" onChange={(lumpSum) => change({ lumpSum })} />}
        <fieldset className="crew-price-sheet__materials">
          <legend>有沒有含料</legend>
          <div className="segmented">
            {[true, false].map((value) => (
              <button key={String(value)} type="button" className={`segmented__option${form.withMaterials === value ? ' segmented__option--active' : ''}`} aria-pressed={form.withMaterials === value} onClick={() => change({ withMaterials: value })}>
                {value ? '含料' : '不含料'}
              </button>
            ))}
          </div>
        </fieldset>
        <label className="field">
          <span>報價有效到（可不填）</span>
          <input className="input" type="date" min={todayInTaipei()} value={form.validUntil} onChange={(event) => change({ validUntil: event.target.value })} />
        </label>
        <label className="field">
          <span>備註（可不填）</span>
          <textarea className="input" rows={3} maxLength={300} value={form.remark} placeholder="例：不含面板、清運另計" onChange={(event) => change({ remark: event.target.value })} />
        </label>
        <p className="crew-price-sheet__total">
          <span>合計{form.mode === 'unit' && blank.length > 0 && blank.length < sheet.lines.length && `（${blank.length} 項還沒填）`}</span>
          <Money amount={total} />
        </p>
        <ErrorText message={error} reveal />
        {asking ? (
          <div className="notice notice--warning stack" role="alertdialog" aria-label="還有項目沒填">
            <p>
              還有 {blank.length} 項沒填：{blank.map(lineTitle).join('、')}。設計師會看到這幾項「沒報」。
            </p>
            <button type="button" className="button button--secondary button--block" onClick={() => goToLine(blank[0].id)}>
              回去填
            </button>
            <button type="button" className="button button--primary button--block button--large" disabled={busy} onClick={() => void send(true)}>
              先送這樣
            </button>
          </div>
        ) : (
          <>
            <button type="button" className="button button--primary button--block button--large" disabled={busy} onClick={() => void send(true)}>
              {sheet.submittedAt ? '重新送出報價' : '送出報價'}
            </button>
            <button type="button" className="button button--secondary button--block" disabled={busy} onClick={() => void send(false)}>
              先存著，晚點再填
            </button>
          </>
        )}
      </section>
    </div>
  )
}

export default CrewPriceView
