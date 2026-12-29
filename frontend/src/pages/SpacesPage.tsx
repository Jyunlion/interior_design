import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { spacesApi } from '../api/spaces.ts'
import type { CaseSpaces } from '../api/types.ts'
import BoardLink from '../components/board/BoardLink.tsx'
import ErrorText from '../components/ErrorText.tsx'
import EmptySketch, { type SketchRow } from '../components/EmptySketch.tsx'
import DesignIcon from '../components/DesignIcon.tsx'
import PageHeader from '../components/PageHeader.tsx'
import SpaceList from '../components/spaces/SpaceList.tsx'
import SpaceRoom from '../components/spaces/SpaceRoom.tsx'
import { hasBoardPieces } from '../lib/boardPieces.ts'
import { caseBoardPath } from '../lib/boardPaths.ts'
import { useWhenRecorded } from '../lib/recorded.ts'
import { finalPath } from '../lib/listEntry.ts'
import { spacesPath } from '../lib/spacePaths.ts'
import { spacesAround, viewSpace } from '../lib/spaceSheet.ts'
import { useFreshLoad } from '../lib/useFreshLoad.ts'
import '../styles/spaces.css'
import { errorMessage } from '../api/request.ts'

const sampleRows: SketchRow[] = [
  { name: '客廳', detail: '插座 8・燈具 6・選材 3', end: '6.0 坪' },
  { name: '主臥', detail: '插座 6・燈具 4・選材 2', end: '3.6 坪' },
]

function SpacesPage() {
  const { caseId: id, space } = useParams()
  const caseId = Number(id)
  const [found, setFound] = useState<CaseSpaces | null>(null)
  const [error, setError] = useState('')
  const { load } = useFreshLoad(
    caseId,
    () => spacesApi.get(caseId),
    (spaces) => {
      setFound(spaces)
      setError('')
    },
    (failure) => setError(errorMessage(failure)),
  )
  const reload = () => void load()
  useWhenRecorded(caseId, reload)

  const at = found?.spaces.findIndex(({ name, names }) => name === space || names.includes(space ?? '')) ?? -1
  if (found && at >= 0) {
    const sheet = found.spaces[at]
    return <SpaceRoom key={sheet.name} caseId={caseId} found={found} view={viewSpace(caseId, spacesAround(found), sheet)} previous={found.spaces[at - 1]?.name} next={found.spaces[at + 1]?.name} onAdded={reload} />
  }
  return (
    <main className="page page--wide space-index">
      <PageHeader title={found || !space ? '空間總覽' : space} icon={(found || !space) && <DesignIcon shape="spaces" />} backTo={found || !space ? `/cases/${caseId}?tab=design` : spacesPath(caseId)} actions={found && hasBoardPieces(found) && <BoardLink to={caseBoardPath(caseId)} />} />
      {found && <p className="sheet-case">{found.caseName}</p>}
      <ErrorText message={error} />
      {!found && !error && <p className="muted">載入中…</p>}
      {found && found.spaces.length > 0 && <SpaceList caseId={caseId} views={found.spaces.map((sheet) => viewSpace(caseId, spacesAround(found), sheet))} />}
      {found && found.spaces.length > 0 && (
        <Link className="button button--secondary button--block" to={finalPath(caseId)}>
          整案還有什麼沒定 ›
        </Link>
      )}
      {found && found.spaces.length === 0 && (
        <EmptySketch
          title="還沒有空間"
          rows={sampleRows}
          action={
            <Link className="button button--primary" to={`/cases/${caseId}/measurements`}>
              去量尺寸
            </Link>
          }
        />
      )}
    </main>
  )
}

export default SpacesPage
