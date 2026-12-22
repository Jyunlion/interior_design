import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { api, errorMessage, materialsApi, photoUrl, thumbUrl } from '../api/client.ts'
import type { Proposal, ProposalSelection, Selection } from '../api/types.ts'
import { chosenMaterials, likelyMaterial, pretickedMaterial, type ProposalMaterial } from '../lib/proposalSelections.ts'
import { openTrades, suggestedTrade } from '../lib/selectionTrades.ts'
import { useFieldError } from '../lib/useFieldError.ts'
import '../styles/materials.css'
import '../styles/proposal-selections.css'
import SaveToLibrary from './case/SaveToLibrary.tsx'
import ErrorText from './ErrorText.tsx'

const reactionBadges = {
  like: { label: '業主喜歡', className: 'badge--confirmed' },
  dislike: { label: '業主不要', className: 'badge--rejected' },
} as const

function ProposalSelections({ proposal }: { proposal: Proposal }) {
  const [made, setMade] = useState<ProposalSelection[] | null>(null)
  const [selections, setSelections] = useState<Selection[]>([])
  const [scheduled, setScheduled] = useState<string[]>([])
  const [ticks, setTicks] = useState<Record<number, boolean>>({})
  const [names, setNames] = useState<Record<number, string>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const nameError = useFieldError<string>()

  useEffect(() => {
    let active = true
    api
      .listProposalSelections(proposal.id)
      .then((list) => active && setMade(list))
      .catch((failure) => active && setError(errorMessage(failure)))
    api
      .listSelections(proposal.caseId)
      .then((list) => active && setSelections(list))
      .catch(() => undefined)
    api
      .listCaseSchedule(proposal.caseId)
      .then((assignments) => active && setScheduled(openTrades(assignments)))
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [proposal.id, proposal.caseId])

  const materials = chosenMaterials(proposal)
  if (materials.length === 0) {
    return null
  }

  const madeItems = new Set(made?.map((selection) => selection.itemId))
  const nameOf = (material: ProposalMaterial) => material.title || (names[material.id] ?? '').trim()
  const tradeOf = (material: ProposalMaterial) => suggestedTrade({ location: material.section, item: nameOf(material) }, selections, scheduled)
  const isTicked = (material: ProposalMaterial) => !madeItems.has(material.id) && (ticks[material.id] ?? pretickedMaterial(material))
  const ticked = materials.filter(isTicked)
  const likely = materials.filter(likelyMaterial)
  const others = materials.filter((material) => !likelyMaterial(material))

  async function create() {
    const unnamed = ticked.find((material) => !nameOf(material))
    if (unnamed) {
      nameError.fail(String(unnamed.id), '請先寫品名，業主確認時才知道是哪一項')
      return
    }
    setBusy(true)
    setError('')
    try {
      const items = ticked.map((material) => ({ itemId: material.id, name: nameOf(material), trade: tradeOf(material) }))
      setMade(await api.createProposalSelections(proposal.id, { items }))
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  function renderRow(material: ProposalMaterial) {
    const done = madeItems.has(material.id)
    const badge = material.reaction && reactionBadges[material.reaction]
    const place = [material.section, tradeOf(material)].filter(Boolean).join('・')
    const field = String(material.id)
    const summary = (
      <>
        <img className="material-thumb" src={thumbUrl(photoUrl(material.photoId))} alt="" loading="lazy" />
        <span className="material-summary proposal-pick__text">
          <strong>{nameOf(material) || material.label}</strong>
          {material.spec ? <span>{material.spec}</span> : !done && <span className="muted">沒寫規格，會填「同提案照片」</span>}
          {place && <span className="muted">{place}</span>}
          {(badge || done) && (
            <span className="proposal-pick__badges">
              {badge && <span className={`badge ${badge.className}`}>{badge.label}</span>}
              {done && <span className="badge badge--paid">已轉選材</span>}
            </span>
          )}
        </span>
      </>
    )
    return (
      <li key={material.id} className="group__item">
        {done ? (
          <div className="proposal-pick">{summary}</div>
        ) : (
          <label className="checkbox proposal-pick">
            <input type="checkbox" checked={isTicked(material)} onChange={(event) => setTicks((current) => ({ ...current, [material.id]: event.target.checked }))} />
            {summary}
          </label>
        )}
        {!done && !material.title && isTicked(material) && (
          <div className="field">
            <label htmlFor={`proposal-pick-name-${field}`}>品名</label>
            <input
              id={`proposal-pick-name-${field}`}
              className="input"
              maxLength={60}
              placeholder="例：吊燈"
              value={names[material.id] ?? ''}
              {...nameError.control(field)}
              onChange={(event) => {
                nameError.clear(field)
                setNames((current) => ({ ...current, [material.id]: event.target.value }))
              }}
            />
            <ErrorText id={nameError.errorId(field)} message={nameError.message(field)} />
          </div>
        )}
        {material.title && <SaveToLibrary title={[material.section, material.title].filter(Boolean).join('・')} save={() => materialsApi.saveProposalItem(material.id, { trade: tradeOf(material) })} />}
      </li>
    )
  }

  return (
    <section className="card stack" aria-label="轉成選材">
      <h2>轉成選材</h2>
      {!made && !error && <p className="muted">載入中…</p>}
      {made && (
        <>
          {likely.length > 0 && <ul className="group">{likely.map(renderRow)}</ul>}
          {others.length > 0 && (
            <details className="proposal-older">
              <summary>業主不要或沒寫品名的 {others.length} 張</summary>
              <ul className="group">{others.map(renderRow)}</ul>
            </details>
          )}
          {made.length > 0 && (
            <p className="notice notice--done proposal-picks-done" role="status">
              <span>已轉 {made.length} 項，業主確認後才算定案</span>
              <Link className="button button--secondary button--small" to={`/cases/${proposal.caseId}?tab=selections`}>
                到選材傳給業主
              </Link>
            </p>
          )}
          {made.length < materials.length && (
            <button type="button" className="button button--primary button--block" disabled={busy || ticked.length === 0} onClick={() => void create()}>
              {ticked.length > 0 ? `建立 ${ticked.length} 項選材` : '先勾要轉成選材的材料'}
            </button>
          )}
        </>
      )}
      <ErrorText message={error} />
    </section>
  )
}

export default ProposalSelections
