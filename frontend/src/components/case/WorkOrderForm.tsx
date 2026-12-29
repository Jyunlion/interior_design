import { Suspense, useId, useRef, useState, type FormEvent } from 'react'
import type { CrewWorkOrderInput, WorkOrderPayment } from '../../api/types.ts'
import { blankLine, formProblem, formTotal, lineFormAmount, orderInput, percentTotal, type StagePercents, type LineForm, type WorkOrderForm as Form } from '../../lib/workOrders.ts'
import { lazyExtra } from '../../lib/lazyExtra.ts'
import { payMoments } from '../../lib/payStages.ts'
import { revealField } from '../../lib/reveal.ts'
import { differs, useUnsavedEdit } from '../../lib/unsavedEdits.ts'
import { useUndoableRemoval, type UndoableRemoval } from '../../lib/useUndoableRemoval.ts'
import PasteBox from '../crewPaste/PasteBox.tsx'
import PasteNotLoaded from '../crewPaste/PasteNotLoaded.tsx'
import ErrorText from '../ErrorText.tsx'
import Money from '../Money.tsx'
import MoneyField from '../MoneyField.tsx'
import MoneyReading from '../MoneyReading.tsx'
import Segmented, { type Choice } from '../Segmented.tsx'
import UndoNotice from '../UndoNotice.tsx'
import '../../styles/work-order.css'
import { lineTitle, workOrderTitle } from '../../lib/workOrderText.ts'
import SeenBy from '../SeenBy.tsx'

const PasteIntoOrder = lazyExtra(() => import('../crewPaste/PasteIntoOrder.tsx'), PasteNotLoaded)

const modes: Choice<Form['mode']>[] = [
  { value: 'unit', label: '每項單價' },
  { value: 'lump', label: '一個總價' },
]

const materials: Choice<boolean>[] = [
  { value: true, label: '含料' },
  { value: false, label: '不含料' },
]

const payments: Choice<WorkOrderPayment>[] = [
  { value: '', label: '先不寫' },
  { value: 'on_finish', label: '完工一次付' },
  { value: 'installments', label: '分次付' },
]

const extraPayments: Choice<WorkOrderPayment>[] = [{ value: '', label: '照原本' }, ...payments.slice(1)]

function StageFields({ percents, onChange }: { percents: StagePercents; onChange: (percents: StagePercents) => void }) {
  const total = percentTotal(percents)
  return (
    <fieldset className="work-order-stages">
      <legend>各期幾 %</legend>
      {payMoments.map(({ at, label }) => (
        <label key={at} className="field">
          <span>{label}</span>
          <input className="input" inputMode="numeric" maxLength={3} value={percents[at]} aria-label={`${label}付幾 %`} onChange={(event) => onChange({ ...percents, [at]: event.target.value })} />
        </label>
      ))}
      {total > 0 && total < 100 && <p className="muted">還差 {100 - total}%</p>}
    </fieldset>
  )
}

type LineProps = { line: LineForm; priced: boolean; extra: boolean; startsOpen: boolean; onChange: (fields: Partial<LineForm>) => void; removal: UndoableRemoval<LineForm> }

function LineFields({ line, priced, extra, startsOpen, onChange, removal }: LineProps) {
  const [open, setOpen] = useState(startsOpen)
  const title = lineTitle(line) || '新項目'
  const amount = lineFormAmount(line)
  return (
    <li className="work-order-line" data-line={line.key}>
      {open ? (
        <>
          <label className="field">
            <span>項目</span>
            <input className="input" value={line.name} maxLength={200} placeholder="例：配管配線" onChange={(event) => onChange({ name: event.target.value })} />
          </label>
          <div className="work-order-line__grid">
            <label className="field">
              <span>數量</span>
              <input className="input" inputMode="decimal" value={line.quantity} onChange={(event) => onChange({ quantity: event.target.value })} />
            </label>
            <label className="field">
              <span>單位</span>
              <input className="input" value={line.unit} maxLength={20} onChange={(event) => onChange({ unit: event.target.value })} />
            </label>
            <label className="field">
              <span>空間</span>
              <input className="input" value={line.space} maxLength={20} placeholder="可不填" onChange={(event) => onChange({ space: event.target.value })} />
            </label>
          </div>
          {(extra || line.deduction) && (
            <label className="checkbox">
              <input type="checkbox" checked={line.deduction} onChange={(event) => onChange({ deduction: event.target.checked })} />
              這項是減作，要扣錢
            </label>
          )}
        </>
      ) : (
        <div className="work-order-line__head">
          <p>
            <strong>{title}</strong>
            <span className="muted">
              {line.deduction && '減 '}
              {line.quantity} {line.unit}
            </span>
          </p>
          <button type="button" className="button button--quiet button--small" aria-label={`改${title}`} onClick={() => setOpen(true)}>
            改
          </button>
        </div>
      )}
      {priced && (
        <MoneyField label={`單價（每${line.unit.trim() || '單位'}）`} aria-label={`${title}單價`} value={line.price} placeholder="元" onChange={(price) => onChange({ price })}>
          {amount !== 0 && (
            <span className="work-order-line__amount">
              小計 <Money amount={amount} />
            </span>
          )}
        </MoneyField>
      )}
      {open && (
        <button type="button" className="button button--danger-text button--small work-order-line__remove" aria-label={`移除${title}`} onClick={() => removal.remove(line, title)}>
          移除這項
        </button>
      )}
    </li>
  )
}

type Props = {
  initial: Form
  who: string
  source?: string
  sourceRemark?: string
  confirmed: boolean
  pasteFor?: { caseId: number; trade: string; crewName: string }
  onSave: (input: CrewWorkOrderInput) => Promise<string>
  onCancel: () => void
}

function WorkOrderForm({ initial, who, source = '', sourceRemark = '', confirmed, pasteFor, onSave, onCancel }: Props) {
  const heading = useId()
  const list = useRef<HTMLUListElement>(null)
  const [form, setForm] = useState(initial)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [pasting, setPasting] = useState(false)
  const [pasted, setPasted] = useState<{ remark: string } | null>(null)
  const element = useRef<HTMLFormElement>(null)
  const change = (fields: Partial<Form>) => {
    setForm((current) => ({ ...current, ...fields }))
    setError('')
  }
  const changeLine = (key: string, fields: Partial<LineForm>) => change({ lines: form.lines.map((line) => (line.key === key ? { ...line, ...fields } : line)) })
  const removal = useUndoableRemoval(form.lines, (lines) => change({ lines }))
  const total = formTotal(form)
  const title = workOrderTitle({ extra: form.extra, total })

  async function store(): Promise<boolean> {
    const problem = formProblem(form)
    if (problem) {
      setError(problem.message)
      if (problem.line) {
        revealField(list.current?.querySelector<HTMLElement>(`[data-line="${problem.line}"] input`))
      }
      return false
    }
    setBusy(true)
    const failure = await onSave(orderInput(form))
    setError(failure)
    setBusy(false)
    return failure === ''
  }

  useUnsavedEdit({ dirty: differs(form, initial), what: title, save: store, element })

  function save(event: FormEvent) {
    event.preventDefault()
    void store()
  }

  if (pasting && pasteFor) {
    return (
      <PasteBox className="stack work-order-form">
        <h3>貼上{who}傳的報價</h3>
        <Suspense fallback={<p className="hint">載入中…</p>}>
          <PasteIntoOrder
            {...pasteFor}
            lines={form.lines}
            onClose={() => setPasting(false)}
            onSaved={(fields, remark) => {
              change(fields)
              setPasted({ remark })
              setPasting(false)
            }}
          />
        </Suspense>
      </PasteBox>
    )
  }

  const shownSource = pasted ? `已帶入剛貼上的報價，可以改。原文留在報價頁的「師傅報價」。` : source
  const shownRemark = pasted ? pasted.remark : sourceRemark

  return (
    <form ref={element} className="stack work-order-form" onSubmit={save} aria-labelledby={heading} noValidate>
      <h3 id={heading}>
        {form.basedOn ? '修改' : ''}
        {title}
      </h3>
      <p className="hint">{confirmed ? `${who}確認過的內容會留著，改完要請他再確認一次。` : `${who}會在原本的連結看到並確認，業主看不到。`}</p>
      {shownSource && <p className="notice">{shownSource}</p>}
      {shownRemark && <p className="notice pre-wrap">師傅報價時寫：「{shownRemark}」</p>}
      {pasteFor && (
        <button type="button" className="button button--secondary button--small" onClick={() => setPasting(true)}>
          貼上師傅傳的報價
        </button>
      )}
      {!form.extra && <Segmented label="怎麼算錢" choices={modes} value={form.mode} onChoose={(mode) => change({ mode })} />}
      <ul ref={list} className="work-order-lines">
        {form.lines.map((line) => (
          <LineFields
            key={line.key}
            line={line}
            priced={form.mode === 'unit'}
            extra={form.extra}
            startsOpen={!line.name}
            onChange={(fields) => changeLine(line.key, fields)}
            removal={removal}
          />
        ))}
      </ul>
      <UndoNotice removal={removal} />
      <button type="button" className="button button--secondary button--small" onClick={() => change({ lines: [...form.lines, blankLine()] })}>
        ＋ 加一項
      </button>
      {form.mode === 'lump' ? (
        <>
          <MoneyField label="總價（NT$）" value={form.lumpSum} placeholder="例：65000" onChange={(lumpSum) => change({ lumpSum })} />
          <MoneyReading text={form.lumpSum} explained />
        </>
      ) : (
        <p className="work-order__total">
          <span>合計</span>
          <Money amount={total} />
        </p>
      )}
      <Segmented label="有沒有含料" choices={materials} value={form.withMaterials} onChoose={(withMaterials) => change({ withMaterials })} />
      <div className="grid-2">
        <label className="field">
          <span>預計進場</span>
          <input className="input" type="date" value={form.startsOn} onChange={(event) => change({ startsOn: event.target.value })} />
        </label>
        <label className="field">
          <span>預計完成</span>
          <input className="input" type="date" min={form.startsOn} value={form.endsOn} onChange={(event) => change({ endsOn: event.target.value })} />
        </label>
      </div>
      <Segmented label="怎麼付款" choices={form.extra ? extraPayments : payments} value={form.payment} onChoose={(payment) => change({ payment })} />
      {form.payment === 'installments' && (
        <>
          <StageFields percents={form.percents} onChange={(percents) => change({ percents })} />
          <label className="field">
            <span>其他付法或補充（可不填）</span>
            <input className="input" value={form.paymentNote} maxLength={100} placeholder="例：配管做完先付 4 成" onChange={(event) => change({ paymentNote: event.target.value })} />
          </label>
        </>
      )}
      <label className="field">
        <span>
          備註（可不填）
          <SeenBy who="crew" />
        </span>
        <textarea className="input" rows={2} value={form.note} maxLength={500} placeholder="例：清運另計、面板業主自備" onChange={(event) => change({ note: event.target.value })} />
      </label>
      <ErrorText message={error} reveal />
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary" onClick={onCancel}>
          取消
        </button>
        <button type="submit" className="button button--primary" disabled={busy}>
          存發包單
        </button>
      </div>
    </form>
  )
}

export default WorkOrderForm
