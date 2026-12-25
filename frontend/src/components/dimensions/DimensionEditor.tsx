import { type KeyboardEvent, useRef, useState } from 'react'
import { createPortal, flushSync } from 'react-dom'
import { errorMessage } from '../../api/client.ts'
import type { DimensionLine } from '../../api/types.ts'
import { lineText } from '../../lib/dimensionText.ts'
import { keepKeyboard } from '../../lib/focus.ts'
import type { MeasurementDraft } from '../../lib/measurements.ts'
import { dimensionLabels, dimensionRule, maxLines, newLine } from '../../lib/photoDimensions.ts'
import { canTake, isTaken, type Take, takeSize } from '../../lib/takeSize.ts'
import type { DimensionSession } from '../../lib/useDimensionSession.ts'
import { useDrawing } from '../../lib/useDrawing.ts'
import { useModalFocus } from '../../lib/useModalFocus.ts'
import { useUnsavedEdit } from '../../lib/unsavedEdits.ts'
import { useVisibleArea } from '../../lib/useVisibleArea.ts'
import DeleteConfirm from '../DeleteConfirm.tsx'
import SizeQuestions from '../SizeQuestions.tsx'
import { useCmFields } from '../useCmFields.ts'
import DimensionStage from './DimensionStage.tsx'
import '../../styles/dimension-editor.css'

type Props = {
  session: DimensionSession
  spaces: string[]
  drafts: MeasurementDraft[] | null
  onTake: (drafts: MeasurementDraft[], space: string) => void
  onRemovePhoto: () => Promise<void>
  onClose: () => void
}

type Notice = { text: string; choices: Extract<Take, { kind: 'ask' }>['choices'] }

const presets: readonly string[] = dimensionLabels

function DimensionEditor({ session, spaces, drafts, onTake, onRemovePhoto, onClose }: Props) {
  const { drawing, change, undo } = useDrawing(session.opened, session.change)
  const [selected, setSelected] = useState('')
  const [notice, setNotice] = useState<Notice | null>(null)
  const [removing, setRemoving] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const sheet = useRef<HTMLDivElement>(null)
  const opener = useRef(document.activeElement as HTMLElement | null)
  const spaceField = useRef<HTMLSelectElement>(null)
  useModalFocus(sheet, opener, null)
  useVisibleArea(sheet)

  const { space, lines } = drawing
  const line = lines.find(({ id }) => id === selected)
  const sizes = useCmFields(
    lines.map(({ id, lengthCm }) => ({ key: id, rule: dimensionRule, value: lengthCm || null, onChange: (cm: number | null) => put({ lengthCm: cm ?? 0 }, id, `${id} length`) })),
  )
  const questions = sizes.questions.questions.filter(({ key }) => key === selected)

  async function finish(): Promise<boolean> {
    setBusy(true)
    setError('')
    try {
      await session.finish()
      return true
    } catch (failure) {
      setError(`還沒存進去：${errorMessage(failure)}`)
      return false
    } finally {
      setBusy(false)
    }
  }

  const save = useUnsavedEdit({ dirty: session.onlyHere && !busy, what: '照片上的尺寸', save: finish, element: sheet, notSent: true })

  function put(patch: Partial<DimensionLine>, id: string, typing = '') {
    setNotice(null)
    change({ space, lines: lines.map((each) => (each.id === id ? { ...each, ...patch } : each)) }, typing)
  }

  function answered(): boolean {
    const doubtful = lines.find(({ id }) => sizes.doubtOf(id) !== '')
    if (!doubtful) {
      return true
    }
    flushSync(() => setSelected(doubtful.id))
    sizes.settled()
    return false
  }

  function mayDrawNext(): boolean {
    if (lines.length >= maxLines) {
      setNotice({ text: `一張照片最多 ${maxLines} 條`, choices: [] })
      return false
    }
    return answered()
  }

  function draw(added: DimensionLine) {
    flushSync(() => {
      setNotice(null)
      setSelected(added.id)
      change({ space, lines: [...lines, added] })
    })
    sheet.current?.querySelector<HTMLInputElement>('.dimension-size input')?.focus({ preventScroll: true })
  }

  function select(id: string) {
    if (answered()) {
      setNotice(null)
      setSelected(id)
    }
  }

  function take(measured: DimensionLine) {
    if (!drafts || !answered()) {
      return
    }
    if (!space.trim()) {
      setNotice({ text: '先選這是哪個空間', choices: [] })
      spaceField.current?.focus()
      return
    }
    const taken = takeSize(drafts, space, measured)
    if (taken.kind === 'taken') {
      setNotice(null)
      onTake(taken.drafts, space)
    } else if (taken.kind !== 'same') {
      setNotice({ text: taken.text, choices: taken.kind === 'ask' ? taken.choices : [] })
    }
  }

  function removeLine(id: string) {
    setNotice(null)
    setSelected('')
    change({ space, lines: lines.filter((each) => each.id !== id) })
  }

  function done() {
    if (answered()) {
      void (session.onlyHere ? save() : Promise.resolve(true)).then((saved) => saved && onClose())
    }
  }

  function closeOnEscape(event: KeyboardEvent) {
    if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
      done()
    }
  }

  const taken = line && drafts ? isTaken(drafts, space, line) : false

  return createPortal(
    <div ref={sheet} className="dimension-editor no-print" role="dialog" aria-modal="true" aria-label="在照片上標尺寸" onKeyDown={closeOnEscape}>
      <header className="dimension-editor__bar">
        <select
          ref={spaceField}
          className="dimension-editor__space"
          aria-label="哪個空間"
          value={space}
          onChange={(event) => {
            setNotice(null)
            change({ space: event.target.value, lines })
          }}
        >
          <option value="">選空間</option>
          {spaces.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
        <button type="button" className="dimension-editor__undo" disabled={!undo} onMouseDown={keepKeyboard} onClick={undo}>
          復原
        </button>
        <button type="button" className="button button--primary" disabled={busy} aria-busy={busy} onClick={done}>
          {busy ? '儲存中…' : '完成'}
        </button>
      </header>
      <DimensionStage url={session.url} lines={lines} selected={selected} mayDrawNext={mayDrawNext} onSelect={select} onDraw={draw} onMove={(moved) => put(moved, moved.id)} />
      <div className="dimension-panel">
        {error && (
          <p className="dimension-panel__error" role="alert">
            {error}
          </p>
        )}
        <SizeQuestions {...sizes.questions} questions={questions} />
        {notice && (
          <div className="notice notice--warning size-question" role="alert">
            <p>{notice.text}</p>
            {notice.choices.length > 0 && (
              <div className="size-question__actions">
                {notice.choices.map((choice) => (
                  <button
                    key={choice.label}
                    type="button"
                    className="button button--secondary button--small"
                    onClick={() => {
                      setNotice(null)
                      onTake(choice.drafts, space)
                    }}
                  >
                    {choice.label}
                  </button>
                ))}
                <button type="button" className="button button--quiet button--small" onClick={() => setNotice(null)}>
                  不改
                </button>
              </div>
            )}
          </div>
        )}
        {removing ? (
          <DeleteConfirm label="這張照片的尺寸" consequence="照片會從丈量移出，原檔留在案件裡。" onDelete={onRemovePhoto} onCancel={() => setRemoving(false)} />
        ) : line ? (
          <>
            <div className="dimension-panel__row">
              <label className="dimension-size">
                <span className="visually-hidden">{line.label || '這條線'}的長度（公分）</span>
                <input key={line.id} className="input" placeholder="長度" {...sizes.inputProps(line.id)} inputMode="numeric" enterKeyHint="done" />
                <span aria-hidden="true">公分</span>
              </label>
              {drafts && canTake(line) && (
                <button type="button" className="button button--secondary" disabled={taken} onMouseDown={keepKeyboard} onClick={() => take(line)}>
                  {taken ? '✓ 已帶入' : '帶入丈量'}
                </button>
              )}
              <button type="button" className="dimension-panel__remove" aria-label={`刪除尺寸 ${lineText(line)}`} onMouseDown={keepKeyboard} onClick={() => removeLine(line.id)}>
                刪除
              </button>
            </div>
            <div className="dimension-labels" role="group" aria-label="這是哪裡">
              {presets.map((name) => (
                <button key={name} type="button" aria-pressed={line.label === name} onMouseDown={keepKeyboard} onClick={() => put({ label: line.label === name ? '' : name }, line.id)}>
                  {name}
                </button>
              ))}
              <input aria-label="其他名稱" placeholder="其他名稱" maxLength={20} value={presets.includes(line.label) ? '' : line.label} onChange={(event) => put({ label: event.target.value }, line.id, `${line.id} label`)} />
            </div>
          </>
        ) : (
          <div className="dimension-panel__row">
            {lines.length > 0 && (
              <div className="dimension-labels" role="group" aria-label="標好的尺寸">
                {lines.map((each) => (
                  <button key={each.id} type="button" onClick={() => select(each.id)}>
                    {lineText(each)}
                  </button>
                ))}
              </div>
            )}
            <button type="button" className="dimension-panel__add" onClick={() => mayDrawNext() && draw(newLine({ x: 0.25, y: 0.5 }, { x: 0.75, y: 0.5 }))}>
              ＋ 加一條
            </button>
            {session.measurePhoto && (
              <button type="button" className="dimension-panel__remove" onClick={() => setRemoving(true)}>
                刪除照片
              </button>
            )}
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}

export default DimensionEditor
