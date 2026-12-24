import { useUndoableRemoval } from '../lib/useUndoableRemoval.ts'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { api, errorMessage } from '../api/client.ts'
import type { Case, Measurement } from '../api/types.ts'
import ActionBar from '../components/ActionBar.tsx'
import ErrorText from '../components/ErrorText.tsx'
import HelpFold from '../components/HelpFold.tsx'
import MeasurementOpenings from '../components/MeasurementOpenings.tsx'
import MeasuredCaseArea from '../components/MeasuredCaseArea.tsx'
import MeasurementConflict from '../components/MeasurementConflict.tsx'
import PageHeader from '../components/PageHeader.tsx'
import RestoredDraftNotice from '../components/RestoredDraftNotice.tsx'
import { formatShortDateTime } from '../lib/format.ts'
import { clearLocalMeasurements, loadLocalMeasurements, saveLocalMeasurements, type LocalMeasurements } from '../lib/localDrafts.ts'
import {
  draftMeasurement,
  formatTenths,
  matchesSaved,
  measurementDrafts,
  measurementMetrics,
  measurementsBasis,
  metricsText,
  newOpening,
  nextMeasurement,
  nextSpaceName,
  openingsProblem,
  parseMeasurements,
  spaceNames,
  totalPingTenths,
  typedHeight,
  type MeasurementDraft,
  type MeasurementField,
  type OpeningDraft,
  type OpeningKind,
} from '../lib/measurements.ts'
import { saveStatusText } from '../lib/saveStatus.ts'

function MeasurementsPage() {
  const caseId = Number(useParams().caseId)
  const [caseData, setCaseData] = useState<Case | null>(null)
  const [drafts, setDrafts] = useState<MeasurementDraft[] | null>(null)
  const [savedSpaces, setSavedSpaces] = useState<Measurement[]>([])
  const [conflict, setConflict] = useState<LocalMeasurements | null>(null)
  const [restoredAt, setRestoredAt] = useState<string | null>(null)
  const [stashedAt, setStashedAt] = useState<Date | null>(null)
  const latest = useRef<MeasurementDraft[] | null>(null)
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [invalid, setInvalid] = useState<{ key: string; field: MeasurementField } | null>(null)
  const [status, setStatus] = useState('')
  const inputs = useRef(new Map<string, HTMLInputElement>())
  const focusNext = useRef<string | null>(null)

  function showDrafts(next: MeasurementDraft[]) {
    latest.current = next
    setDrafts(next)
  }

  function showSaved(items: Measurement[]) {
    showDrafts(measurementDrafts(items))
    setDirty(false)
    setRestoredAt(null)
    setStashedAt(null)
    setConflict(null)
  }

  function showUnsaved(local: LocalMeasurements) {
    showDrafts(local.drafts)
    setDirty(true)
    setRestoredAt(local.savedAt)
    setStashedAt(new Date(local.savedAt))
    setConflict(null)
  }

  function discardUnsaved() {
    clearLocalMeasurements(caseId)
    showSaved(savedSpaces)
    setError('')
    setInvalid(null)
  }

  function continueUnsaved(local: LocalMeasurements) {
    saveLocalMeasurements(caseId, savedSpaces, local.drafts, new Date(local.savedAt))
    showUnsaved(local)
  }

  useEffect(() => {
    Promise.all([api.getCase(caseId), api.listMeasurements(caseId)])
      .then(([loadedCase, items]) => {
        setCaseData(loadedCase)
        setSavedSpaces(items)
        const local = loadLocalMeasurements(caseId)
        if (local && !matchesSaved(local.drafts, items)) {
          if (local.basis === measurementsBasis(items)) {
            showUnsaved(local)
          } else {
            setConflict(local)
          }
          return
        }
        clearLocalMeasurements(caseId)
        showSaved(items)
      })
      .catch((failure) => setError(errorMessage(failure)))
  }, [caseId])

  function bind(key: string, field: MeasurementField) {
    const id = `${key}-${field}`
    return {
      ref: (element: HTMLInputElement | null) => {
        if (element) {
          inputs.current.set(id, element)
          if (focusNext.current === id) {
            focusNext.current = null
            element.focus()
          }
        } else {
          inputs.current.delete(id)
        }
      },
      'aria-invalid': invalid?.key === key && invalid.field === field ? true : undefined,
    }
  }

  function change(next: MeasurementDraft[]) {
    showDrafts(next)
    setDirty(true)
    setStatus('')
    saveLocalMeasurements(caseId, savedSpaces, next)
    setStashedAt(new Date())
  }

  const removal = useUndoableRemoval(drafts ?? [], change)

  function update(key: string, patch: Partial<MeasurementDraft>) {
    if (!drafts) {
      return
    }
    const openings = drafts.find((d) => d.key === key)?.openings ?? []
    if (invalid && (invalid.key === key || openings.some((opening) => opening.key === invalid.key))) {
      setInvalid(null)
      setError('')
    }
    change(drafts.map((d) => (d.key === key ? { ...d, ...patch } : d)))
  }

  function addOpening(draft: MeasurementDraft, kind: OpeningKind) {
    const opening = newOpening(drafts ?? [], kind)
    if (!opening.width) {
      focusNext.current = `${opening.key}-width`
    }
    update(draft.key, { openings: [...draft.openings, opening] })
  }

  function updateOpening(draft: MeasurementDraft, key: string, patch: Partial<OpeningDraft>) {
    update(draft.key, { openings: draft.openings.map((opening) => (opening.key === key ? { ...opening, ...patch } : opening)) })
  }

  function add(base: string) {
    if (!drafts) {
      return
    }
    const draft = nextMeasurement(drafts, base ? nextSpaceName(drafts, base) : '')
    focusNext.current = `${draft.key}-${base ? 'length' : 'name'}`
    change([...drafts, draft])
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!drafts) {
      return
    }
    const parsed = parseMeasurements(drafts)
    if ('error' in parsed) {
      setError(parsed.error)
      setInvalid({ key: parsed.key, field: parsed.field })
      inputs.current.get(`${parsed.key}-${parsed.field}`)?.focus()
      return
    }
    setBusy(true)
    setError('')
    try {
      const saved = await api.replaceMeasurements(caseId, parsed.items)
      setSavedSpaces(saved)
      if (latest.current === drafts) {
        clearLocalMeasurements(caseId)
        showSaved(saved)
      } else if (latest.current) {
        saveLocalMeasurements(caseId, saved, latest.current)
      }
      setStatus(`已儲存 ${saved.length} 個空間`)
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  const saved = (drafts ?? []).map(draftMeasurement).filter((m) => m !== null)
  const total = totalPingTenths(saved)

  return (
    <main className="page page--with-bar">
      <PageHeader title="丈量尺寸" backTo={`/cases/${caseId}?tab=design`} />
      {caseData && <p className="muted">{caseData.name}</p>}
      {conflict && (
        <MeasurementConflict saved={savedSpaces} local={conflict} onUseLocal={() => continueUnsaved(conflict)} onUseSaved={discardUnsaved} />
      )}
      {restoredAt && <RestoredDraftNotice text={`已還原 ${formatShortDateTime(restoredAt)} 還沒儲存的丈量。`} action="放棄修改" disabled={busy} onDiscard={discardUnsaved} />}
      {drafts && (
        <form className="stack" onSubmit={handleSubmit}>
          {drafts.length === 0 ? (
            <p className="empty">現場量好各空間的長、寬（公分），自動算坪數與周長，報價時直接帶入數量。不規則的空間可以拆成幾個長方形。</p>
          ) : (
            <>
              <p className="hint">
                共 {saved.length} 個空間，地坪合計 {formatTenths(total)} 坪
              </p>
              {caseData && <MeasuredCaseArea caseData={caseData} totalTenths={total} onUpdated={setCaseData} />}
            </>
          )}
          {drafts.map((draft) => {
            const valid = draftMeasurement(draft)
            const openingWarning = valid ? openingsProblem(valid) : ''
            return (
              <fieldset key={draft.key} className="card measure-card">
                <legend className="visually-hidden">{draft.name || '未命名空間'}</legend>
                <div className="measure-card__head">
                  <label className="field">
                    <span>空間</span>
                    <input className="input" value={draft.name} maxLength={20} placeholder="例：客廳" {...bind(draft.key, 'name')} onChange={(e) => update(draft.key, { name: e.target.value })} />
                  </label>
                  <button
                    type="button"
                    className="button button--danger-text button--small"
                    aria-label={`刪除${draft.name || '這個空間'}`}
                    onClick={() => removal.remove(draft, draft.name.trim() || (draft.length || draft.width || typedHeight(draft) ? '沒有名稱的空間' : ''))}
                  >
                    刪除
                  </button>
                </div>
                <div className="measure-card__sizes">
                  <label className="field">
                    <span>長 cm</span>
                    <input className="input" inputMode="numeric" pattern="[0-9]*" value={draft.length} {...bind(draft.key, 'length')} onChange={(e) => update(draft.key, { length: e.target.value })} />
                  </label>
                  <label className="field">
                    <span>寬 cm</span>
                    <input className="input" inputMode="numeric" pattern="[0-9]*" value={draft.width} {...bind(draft.key, 'width')} onChange={(e) => update(draft.key, { width: e.target.value })} />
                  </label>
                  <label className="field">
                    <span>天花高 cm</span>
                    <input className="input" inputMode="numeric" pattern="[0-9]*" value={draft.height} placeholder="選填" {...bind(draft.key, 'height')} onChange={(e) => update(draft.key, { height: e.target.value, heightFrom: undefined })} />
                  </label>
                </div>
                {draft.heightFrom && <p className="hint">天花高沿用{draft.heightFrom}</p>}
                <MeasurementOpenings
                  spaceName={draft.name || '這個空間'}
                  openings={draft.openings}
                  bind={bind}
                  onAdd={(kind) => addOpening(draft, kind)}
                  onChange={(key, patch) => updateOpening(draft, key, patch)}
                  onReplace={(openings) => update(draft.key, { openings })}
                />
                <p className={valid ? 'measure-card__metrics' : 'hint'} aria-live="polite">
                  {valid ? metricsText(measurementMetrics(valid)) : '填長、寬就會算出坪數與周長'}
                </p>
                {openingWarning && <p className="hint text-warning">{openingWarning}</p>}
                <label className="field">
                  <span>備註（選填）</span>
                  <input className="input" value={draft.note} maxLength={100} placeholder="例：含走道、扣柱子" onChange={(e) => update(draft.key, { note: e.target.value })} />
                </label>
              </fieldset>
            )
          })}
          <div className="stack">
            <strong>新增空間</strong>
            <div className="measure-names" role="group" aria-label="新增空間">
              {spaceNames.map((name) => (
                <button key={name} type="button" className="chip-link" onClick={() => add(name)}>
                  {name}
                </button>
              ))}
              <button type="button" className="chip-link" onClick={() => add('')}>
                其他
              </button>
            </div>
            <HelpFold topic="坪數怎麼算">坪＝m² ÷ 3.3058；周長以台尺（30.3 cm）計；牆面＝周長 × 天花高，扣掉門窗，有填天花高才算；天花面積和地坪相同。都取到小數一位。</HelpFold>
          </div>
          <ErrorText message={error} reveal />
          <ActionBar status={dirty && !busy ? saveStatusText({ phase: 'idle' }, true, stashedAt) : status}>
            <Link className="button button--secondary" to={`/cases/${caseId}?tab=quotes`}>
              回報價
            </Link>
            <button className="button button--primary" type="submit" disabled={busy || !dirty}>
              儲存丈量
            </button>
          </ActionBar>
        </form>
      )}
      {!drafts && <ErrorText message={error} />}
    </main>
  )
}

export default MeasurementsPage
