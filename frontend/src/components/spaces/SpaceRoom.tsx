import { type CSSProperties, Suspense, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import type { CaseSpaces } from '../../api/types.ts'
import { hasBoardPieces } from '../../lib/boardPieces.ts'
import { caseBoardPath } from '../../lib/boardPaths.ts'
import { boardPhotos, sitePhotos } from '../../lib/spacePhotos.ts'
import { lazyPage } from '../../lib/lazyPage.ts'
import { addPath, spacePath, spacesPath } from '../../lib/spacePaths.ts'
import { spaceMessage } from '../../lib/spaceMessage.ts'
import { otherNames, settledText, type SpacePart, type SpaceView } from '../../lib/spaceSheet.ts'
import { useSwipe } from '../../lib/useSwipe.ts'
import { useWideScreen } from '../../lib/useWideScreen.ts'
import ActionBar from '../ActionBar.tsx'
import BoardLink from '../board/BoardLink.tsx'
import PageHeader from '../PageHeader.tsx'
import PhotoViewer from '../present/PhotoViewer.tsx'
import { partLabels } from './partLabels.ts'
import { SpaceBoards, SpaceGaps, SpaceHero, SpaceSize } from './SpaceHead.tsx'
import SpaceLists from './SpaceLists.tsx'
import { photoUrl } from '../../api/fileUrls.ts'

const SpaceAddSheet = lazyPage(() => import('./SpaceAddSheet.tsx'))

type Props = { caseId: number; found: CaseSpaces; view: SpaceView; previous?: string; next?: string; onAdded: () => void }

const noHandlers = {}

function SpaceRoom({ caseId, found, view, previous, next, onAdded }: Props) {
  const { sheet, absent } = view
  const navigate = useNavigate()
  const wide = useWideScreen()
  const [shown, setShown] = useState<number | null>(null)
  const [adding, setAdding] = useState<SpacePart | 'any' | null>(null)
  const goTo = (name: string) => void navigate(spacePath(caseId, name), { replace: true })
  const { offset, handlers } = useSwipe({ hasPrevious: previous !== undefined, hasNext: next !== undefined, onStep: (step) => goTo((step === -1 ? previous : next) ?? sheet.name) })
  const board = boardPhotos(sheet)
  const site = sitePhotos(sheet)
  const photos = [...board, ...site]
  const canAdd = !found.archived && sheet.kind !== 'unplaced'
  const missing = canAdd ? absent : []
  const alias = otherNames(sheet)
  const size = sheet.kind === 'room' && <SpaceSize caseId={caseId} sheet={sheet} />
  const swiping = !wide && offset !== null

  return (
    <>
      <main className={`page page--with-bar page--wide desk space-page${swiping ? ' space-page--swiping' : ''}`} style={{ '--swipe': `${offset ?? 0}px` } as CSSProperties} {...(wide ? noHandlers : handlers)}>
        <PageHeader title={sheet.name} backTo={spacesPath(caseId)} actions={hasBoardPieces({ choices: found.choices, spaces: [sheet] }) && <BoardLink to={caseBoardPath(caseId, sheet.name)} />} />
        <p className="sheet-case">{[found.caseName, alias].filter(Boolean).join('・')}</p>
        <div className="desk__side">
          {board.length > 0 ? <SpaceHero photos={board} onOpen={setShown} /> : size}
          <SpaceBoards sheet={sheet} />
          <SpaceGaps space={sheet.name} gaps={view.gaps} settled={settledText(view)} message={found.archived ? '' : spaceMessage(found, view)} />
          {missing.length > 0 && (
            <div className="space-absent" role="group" aria-label={`${sheet.name}還沒有的`}>
              <span>還沒有</span>
              {missing.map((part) =>
                part === 'material' || part === 'photo' ? (
                  <Link key={part} className="chip-link" to={addPath(caseId, sheet.name, part)}>
                    ＋ {partLabels[part]}
                  </Link>
                ) : (
                  <button key={part} type="button" className="chip-link" onClick={() => setAdding(part)}>
                    ＋ {partLabels[part]}
                  </button>
                ),
              )}
            </div>
          )}
          {board.length > 0 && size}
        </div>
        <div className="desk__main space-lists">
          <SpaceLists caseId={caseId} view={view} quote={found.quote} site={site} onOpen={(at) => setShown(board.length + at)} />
        </div>
        <ActionBar>
          {previous !== undefined && (
            <Link className="button button--quiet space-step" to={spacePath(caseId, previous)} replace aria-label={`上一間：${previous}`}>
              <span aria-hidden="true">‹</span> <span className="space-step__name">{previous}</span>
            </Link>
          )}
          {canAdd && (
            <button type="button" className="button button--primary" onClick={() => setAdding('any')}>
              ＋ 加一項
            </button>
          )}
          {next !== undefined && (
            <Link className="button button--quiet space-step space-step--next" to={spacePath(caseId, next)} replace aria-label={`下一間：${next}`}>
              <span className="space-step__name">{next}</span> <span aria-hidden="true">›</span>
            </Link>
          )}
        </ActionBar>
      </main>
      <Suspense>{adding && <SpaceAddSheet caseId={caseId} sheet={sheet} start={adding === 'any' ? null : adding} onAdded={onAdded} onClose={() => setAdding(null)} />}</Suspense>
      {shown !== null && <PhotoViewer photos={photos} start={shown} photoSrc={photoUrl} onClose={() => setShown(null)} />}
    </>
  )
}

export default SpaceRoom
