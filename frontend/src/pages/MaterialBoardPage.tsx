import { useMemo } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { api } from '../api/client.ts'
import { materialsApi } from '../api/materials.ts'
import { spacesApi } from '../api/spaces.ts'
import type { CaseSpaces, Material, Proposal, ProposalOption } from '../api/types.ts'
import BoardEditor, { type BoardOwner } from '../components/board/BoardEditor.tsx'
import ErrorText from '../components/ErrorText.tsx'
import EmptySketch from '../components/EmptySketch.tsx'
import SketchTiles, { type SketchTile } from '../components/SketchTiles.tsx'
import PageHeader from '../components/PageHeader.tsx'
import { type BoardSource, caseSource, librarySource, schemeSource, spaceSource } from '../lib/materialBoard.ts'
import { materialsPath, newMaterialPath } from '../lib/materials.ts'
import { chosenOption } from '../lib/proposals.ts'
import { spacePath, spacesPath } from '../lib/spacePaths.ts'
import { useLoaded } from '../lib/useLoaded.ts'
import '../styles/material-board.css'
import { designApi } from '../api/design.ts'
import { studioLogoApi } from '../api/studioLogo.ts'
import { studioLogoUrl } from '../api/fileUrls.ts'

type Found = { materials: Material[] } | { spaces: CaseSpaces; proposal: Proposal | null }

type Board = { source: BoardSource; caseName: string; options: ProposalOption[]; optionId: number }

async function find(caseId: number, proposalId: number): Promise<Found> {
  if (caseId === 0) {
    return { materials: await materialsApi.list() }
  }
  const [spaces, proposal] = await Promise.all([spacesApi.get(caseId), proposalId ? designApi.getProposal(proposalId) : null])
  return { spaces, proposal }
}

function boardOf(found: Found, caseId: number, space: string, optionId: number): Board {
  if ('materials' in found) {
    return { source: librarySource(found.materials), caseName: '', options: [], optionId: 0 }
  }
  const { spaces, proposal } = found
  if (proposal) {
    const { options } = proposal
    const shown = options.find(({ id }) => id === optionId) ?? chosenOption(options) ?? options[0]
    return { source: schemeSource(proposal, shown?.id ?? 0, spaces), caseName: spaces.caseName, options, optionId: shown?.id ?? 0 }
  }
  const sheet = spaces.spaces.find(({ name, names }) => name === space || names.includes(space))
  return { source: sheet ? spaceSource(caseId, spaces, sheet) : caseSource(caseId, spaces), caseName: spaces.caseName, options: [], optionId: 0 }
}

async function findOwner(): Promise<BoardOwner> {
  const [{ name }, { logo }] = await Promise.all([api.getStudio(), studioLogoApi.get()])
  return { name: name.trim(), ...(logo ? { logo: { width: logo.width, height: logo.height }, logoUrl: studioLogoUrl(logo) } : {}) }
}

function backFrom(caseId: number, space: string, proposalId: number, from: string | null): string {
  if (caseId === 0) {
    return materialsPath
  }
  if (proposalId) {
    return `/proposals/${proposalId}`
  }
  if (space) {
    return spacePath(caseId, space)
  }
  return from === 'selections' ? `/cases/${caseId}?tab=selections` : spacesPath(caseId)
}

const sampleTiles: SketchTile[] = [
  { fill: 'repeating-linear-gradient(90deg, #c89f72 0 22px, #b98e60 22px 24px)', name: '地板' },
  { fill: 'conic-gradient(from 90deg at 2px 2px, #a5aaa8 25%, #8d9391 0) 0 0 / 30px 30px', name: '主浴壁磚' },
  { fill: 'repeating-linear-gradient(90deg, #7a5539 0 22px, #6a472d 22px 24px)', name: '電視櫃' },
  { fill: '#9cae9a', name: '主牆色' },
]

function whereToAdd(caseId: number, proposalId: number) {
  if (proposalId) {
    return { to: `/proposals/${proposalId}`, label: '去提案加照片' }
  }
  return caseId === 0 ? { to: newMaterialPath, label: '＋ 新增材料' } : { to: `/cases/${caseId}?tab=selections`, label: '去選材加照片' }
}

function MaterialBoardPage() {
  const caseId = Number(useParams().caseId ?? 0)
  const [params, setParams] = useSearchParams()
  const space = params.get('space') ?? ''
  const proposalId = Number(params.get('proposal') ?? 0)
  const optionId = Number(params.get('option') ?? 0)
  const found = useLoaded(`board:${caseId}:${proposalId}`, () => find(caseId, proposalId))
  const owner = useLoaded('board-owner', findOwner)
  const value = found.value
  const board = useMemo(() => value && boardOf(value, caseId, space, optionId), [value, caseId, space, optionId])
  const source = board?.source
  const empty = source && source.pieces.length === 0 && source.colors.length === 0
  const error = found.error || owner.error
  const start = whereToAdd(caseId, proposalId)

  return (
    <main className="page page--with-bar page--wide desk desk--right board-page">
      <PageHeader title="材質板" backTo={backFrom(caseId, space, proposalId, params.get('from'))} />
      {board?.caseName && <p className="sheet-case">{board.caseName}</p>}
      <ErrorText message={error} />
      {!error && (!board || !owner.value) && <p className="muted">載入中…</p>}
      {empty && (
        <EmptySketch
          title="還沒有照片或配色"
          action={
            <Link className="button button--primary" to={start.to}>
              {start.label}
            </Link>
          }
        >
          <SketchTiles tiles={sampleTiles} />
        </EmptySketch>
      )}
      {source && !empty && owner.value && (
        <BoardEditor key={source.scope} source={source} owner={owner.value}>
          {board.options.length > 1 && (
            <div className="chip-row" role="group" aria-label="哪個方案">
              {board.options.map(({ id, name }) => (
                <button
                  key={id}
                  type="button"
                  className={`chip-link${id === board.optionId ? ' chip-link--active' : ''}`}
                  aria-pressed={id === board.optionId}
                  onClick={() => setParams({ proposal: String(proposalId), option: String(id) }, { replace: true })}
                >
                  {name}
                </button>
              ))}
            </div>
          )}
        </BoardEditor>
      )}
    </main>
  )
}

export default MaterialBoardPage
