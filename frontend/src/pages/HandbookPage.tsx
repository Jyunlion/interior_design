import { type CSSProperties, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router'
import { api } from '../api/client.ts'
import { casePageApi } from '../api/casePage.ts'
import { needsApi } from '../api/clientLists.ts'
import { finalDesignApi } from '../api/designSteps.ts'
import { furnishingsApi } from '../api/furnishings.ts'
import { handbookApi } from '../api/handbook.ts'
import { errorMessage } from '../api/request.ts'
import { spacesApi } from '../api/spaces.ts'
import { studioLogoApi } from '../api/studioLogo.ts'
import type { Case, Handbook, HandbookAudience, HandbookChoices, Need, StudioLogo } from '../api/types.ts'
import ActionBar from '../components/ActionBar.tsx'
import ErrorText from '../components/ErrorText.tsx'
import HandbookContents from '../components/handbook/HandbookContents.tsx'
import HandbookCover from '../components/handbook/HandbookCover.tsx'
import HandbookNeedsSheet from '../components/handbook/HandbookNeedsSheet.tsx'
import HandbookOpenList from '../components/handbook/HandbookOpenList.tsx'
import HandbookOpenSheet from '../components/handbook/HandbookOpenSheet.tsx'
import HandbookOptions from '../components/handbook/HandbookOptions.tsx'
import HandbookOptionsSheet from '../components/handbook/HandbookOptionsSheet.tsx'
import HandbookRoom from '../components/handbook/HandbookRoom.tsx'
import LoadRetryNotice from '../components/LoadRetryNotice.tsx'
import MissingCasePage from '../components/MissingCasePage.tsx'
import PageHeader from '../components/PageHeader.tsx'
import PaperPreview from '../components/wall/PaperPreview.tsx'
import { todayInTaipei } from '../lib/format.ts'
import { type BookSources, buildBook, chosenRooms, contentKey, handbookTitle, openOnPaper, wordsFor } from '../lib/handbook.ts'
import { bookNeeds } from '../lib/needLandings.ts'
import { finalPath } from '../lib/listEntry.ts'
import { usePageTitle } from '../lib/pageTitle.ts'
import { printWithPhotos } from '../lib/printWithPhotos.ts'
import { placeOnPaper } from '../lib/siteWall.ts'
import { spacesPath } from '../lib/spacePaths.ts'
import { lookVars } from '../lib/studioLook.ts'
import { useLoaded } from '../lib/useLoaded.ts'
import { bookPageCss } from '../lib/usePrintFooter.ts'
import { usePrintPage } from '../lib/usePrintPage.ts'
import { useWideScreen } from '../lib/useWideScreen.ts'
import '../styles/site-wall.css'
import '../styles/spaces.css'
import '../styles/handbook.css'

type Desk = { caseData: Pick<Case, 'id' | 'name' | 'clientName' | 'address'>; sources: BookSources; needs: Need[]; book: Handbook; studio: { name: string; color: string; logo: StudioLogo | null } }

async function openDesk(caseId: number): Promise<Desk> {
  const [caseData, spaces, furnishings, final, { needs }, book, studio, { logo }] = await Promise.all([
    casePageApi.getCase(caseId),
    spacesApi.get(caseId),
    furnishingsApi.get(caseId),
    finalDesignApi.get(caseId),
    needsApi.list(caseId),
    handbookApi.get(caseId),
    api.getStudio(),
    studioLogoApi.get(),
  ])
  return { caseData, sources: { caseId, spaces, furnishings, final }, needs, book, studio: { name: studio.name.trim(), color: studio.color ?? '', logo: logo ?? null } }
}

const readers: { audience: HandbookAudience; name: string }[] = [
  { audience: 'client', name: '給業主' },
  { audience: 'crew', name: '給師傅' },
]

const unnamedCase = '室內設計案'

function HandbookDesk({ desk: { caseData, sources, needs, book: opened, studio } }: { desk: Desk }) {
  const caseId = caseData.id
  const wide = useWideScreen()
  const [book, setBook] = useState(opened)
  const [audience, setAudience] = useState<HandbookAudience>('client')
  const [choosing, setChoosing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const saving = useRef<Promise<unknown>>(Promise.resolve())

  const choices = book[audience]
  const forCrew = audience === 'crew'
  const { rooms, open } = useMemo(() => buildBook(sources, audience), [sources, audience])
  const landed = useMemo(() => bookNeeds(needs, wordsFor('client', caseData.clientName)), [needs, caseData.clientName])
  const { withNeeds = false } = book.client
  const content = useMemo(() => contentKey(buildBook(sources, 'client').rooms, withNeeds ? landed : []), [sources, landed, withNeeds])
  const words = useMemo(() => wordsFor(audience, caseData.clientName), [audience, caseData.clientName])
  const shown = chosenRooms(rooms, choices)
  const openShown = openOnPaper(open, choices, words)
  const withOpen = choices.withOpen && openShown.length > 0
  const same = book.version > 0 && book.content === content
  const version = same ? book.version : book.version + 1
  const name = words(forCrew ? placeOnPaper(caseData) : caseData.name) || unnamedCase

  usePageTitle([handbookTitle, name].join(' '))
  usePrintPage(bookPageCss(`${name}　${handbookTitle} 第 ${version} 版`))

  function change(next: HandbookChoices) {
    setBook((current) => ({ ...current, [audience]: next }))
    saving.current = saving.current
      .then(() => handbookApi.choose(caseId, { ...next, audience }))
      .then(() => setError(''))
      .catch((failure) => setError(`選的內容沒存到，下次要重選。${errorMessage(failure)}`))
  }

  async function print() {
    setBusy(true)
    try {
      if (!same) {
        const { version: printed, content: key, issuedOn } = await handbookApi.issue(caseId, content)
        setBook((current) => ({ ...current, version: printed, content: key, issuedOn }))
      }
      setError('')
      await printWithPhotos()
    } catch (failure) {
      setError(errorMessage(failure))
    }
    setBusy(false)
  }

  const options = { rooms, hasOpen: openOnPaper(open, { ...choices, hiddenRooms: [] }, words).length > 0, hasNeeds: !forCrew && landed.length > 0, choices, onChange: change }
  return (
    <main className="page page--wide page--with-bar desk wall-page book-page">
      <PageHeader title={handbookTitle} backTo={finalPath(caseId)} />
      <div className="desk__side wall-options">
        <div className="segmented" role="group" aria-label="給誰看">
          {readers.map((reader) => (
            <button key={reader.audience} type="button" className={`segmented__option${reader.audience === audience ? ' segmented__option--active' : ''}`} aria-pressed={reader.audience === audience} onClick={() => setAudience(reader.audience)}>
              {reader.name}
            </button>
          ))}
        </div>
        {forCrew && <p className="hint">沒有業主姓名和價錢。</p>}
        <HandbookOpenList open={open} empty={rooms.length === 0} printed={withOpen} />
        {wide && rooms.length > 0 && <HandbookOptions {...options} />}
      </div>
      <div className="desk__main">
        {rooms.length === 0 && (
          <p className="empty">
            還沒有定下來的內容。選好材料，或填好櫃體、燈具、插座的尺寸，就會排進來。<Link to={spacesPath(caseId)}>去空間總覽</Link>
          </p>
        )}
        {rooms.length > 0 && shown.length === 0 && <p className="empty">沒有選到內容，至少留一個空間和一種內容。</p>}
        {shown.length > 0 && (
          <PaperPreview>
            <div className="book" style={(studio.color ? lookVars(studio.color) : {}) as CSSProperties}>
              <HandbookCover name={name} address={words(caseData.address)} photoId={book.coverPhotoId ?? 0} studioName={studio.name} logo={studio.logo} version={version} issuedOn={same ? book.issuedOn : todayInTaipei()} forCrew={forCrew} />
              {shown.length > 1 && <HandbookContents rooms={shown} />}
              {shown.map((room) => (
                <HandbookRoom key={room.key} room={room} />
              ))}
              {!forCrew && withNeeds && landed.length > 0 && <HandbookNeedsSheet groups={landed} />}
              {withOpen && <HandbookOpenSheet open={openShown} />}
            </div>
          </PaperPreview>
        )}
      </div>
      <ActionBar notice={<ErrorText message={error} />}>
        {!wide && rooms.length > 0 && (
          <button type="button" className="button button--secondary" onClick={() => setChoosing(true)}>
            選內容
          </button>
        )}
        <button type="button" className="button button--primary" disabled={busy || shown.length === 0} onClick={() => void print()}>
          列印或存成 PDF
        </button>
      </ActionBar>
      {choosing && !wide && <HandbookOptionsSheet {...options} onClose={() => setChoosing(false)} />}
    </main>
  )
}

function HandbookPage() {
  const caseId = Number(useParams().caseId)
  const load = useLoaded(`handbook:${caseId}`, () => openDesk(caseId))
  if (load.missing) {
    return <MissingCasePage title={handbookTitle} />
  }
  if (!load.value) {
    return (
      <main className="page">
        <PageHeader title={handbookTitle} backTo={finalPath(caseId)} />
        {load.phase === 'failed' ? <LoadRetryNotice text={`說明書的內容沒載入。${load.error}`} onRetry={load.reload} /> : <p className="muted">載入中…</p>}
      </main>
    )
  }
  return <HandbookDesk key={caseId} desk={load.value} />
}

export default HandbookPage
