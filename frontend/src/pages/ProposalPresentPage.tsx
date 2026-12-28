import { useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router'
import { inPersonApi } from '../api/inPerson.ts'
import type { Proposal, ProposalItem, ProposalReaction } from '../api/types.ts'
import ErrorText from '../components/ErrorText.tsx'
import SlideView from '../components/present/SlideView.tsx'
import SwipeTrack from '../components/present/SwipeTrack.tsx'
import { chapters, itemReaction, proposalSlides, slideTitle, withReaction } from '../lib/proposalSlides.ts'
import { useDialogKeys } from '../lib/useDialogKeys.ts'
import { useLoaded } from '../lib/useLoaded.ts'
import { useWakeLock } from '../lib/useWakeLock.ts'
import '../styles/photo-slides.css'
import '../styles/proposal-present.css'
import { casePageApi } from '../api/casePage.ts'
import { designApi } from '../api/design.ts'
import { errorMessage } from '../api/request.ts'

const savingPatience = 3000

function ProposalPresentPage() {
  const proposalId = Number(useParams().proposalId)
  const navigate = useNavigate()
  const openedInside = useLocation().key !== 'default'
  const loaded = useLoaded(`proposal:${proposalId}`, () => designApi.getProposal(proposalId))
  const caseId = loaded.value?.caseId
  const caseInfo = useLoaded(caseId ? `case:${caseId}` : null, () => casePageApi.getCase(caseId ?? 0))
  const [changed, setChanged] = useState<Proposal | null>(null)
  const [at, setAt] = useState(0)
  const [listing, setListing] = useState(false)
  const [error, setError] = useState('')
  const saving = useRef<Promise<unknown>>(Promise.resolve())
  const proposal = changed ?? loaded.value
  const slides = useMemo(() => (proposal ? proposalSlides(proposal) : []), [proposal])
  useWakeLock()

  function goTo(place: number) {
    setAt(Math.min(Math.max(place, 0), Math.max(slides.length - 1, 0)))
    setListing(false)
    setError('')
  }

  const step = (by: -1 | 1) => goTo(at + by)

  async function leave() {
    await Promise.race([saving.current, new Promise((resolve) => setTimeout(resolve, savingPatience))])
    if (openedInside) {
      void navigate(-1)
    } else {
      void navigate(`/proposals/${proposalId}`, { replace: true })
    }
  }

  const exitButton = useDialogKeys<HTMLButtonElement>({
    ArrowLeft: () => step(-1),
    ArrowRight: () => step(1),
    Escape: () => (listing ? setListing(false) : void leave()),
  })

  function change(update: (current: Proposal) => Proposal) {
    setChanged((current) => {
      const latest = current ?? loaded.value
      return latest && update(latest)
    })
  }

  function mark(item: ProposalItem, picked: ProposalReaction) {
    const reaction = item.reaction === picked ? '' : picked
    setError('')
    change((current) => withReaction(current, item.id, reaction))
    saving.current = saving.current.then(async () => {
      try {
        await inPersonApi.mark(proposalId, { itemId: item.id, reaction })
      } catch (failure) {
        change((current) => (itemReaction(current, item.id)?.reaction === reaction ? withReaction(current, item.id, item.reaction) : current))
        setError(`剛才的標記沒存到：${errorMessage(failure)}`)
      }
    })
  }

  async function choose(optionId: number) {
    await saving.current
    setChanged(await inPersonApi.choose(proposalId, { optionId }))
  }

  if (!proposal) {
    return (
      <main className="present">
        <header className="present__bar">
          <button ref={exitButton} type="button" className="present__exit" aria-label="結束簡報" onClick={() => void leave()}>
            ×
          </button>
        </header>
        <div className="present__loading">{loaded.error ? <ErrorText message={loaded.error} /> : <p className="muted">載入中…</p>}</div>
      </main>
    )
  }

  const slide = slides[at]
  const editable = !proposal.superseded && (proposal.status === 'draft' || proposal.status === 'sent')
  const title = slideTitle(slide, proposal)

  return (
    <main className="present">
      <header className="present__bar">
        <button ref={exitButton} type="button" className="present__exit" aria-label="結束簡報" onClick={() => void leave()}>
          ×
        </button>
        <h1>
          <button type="button" className="present__title" aria-label={`${title}，跳到其他頁`} aria-expanded={listing} onClick={() => setListing(!listing)}>
            <span>{title}</span>
            <span aria-hidden="true">▾</span>
          </button>
        </h1>
        <p className="present__place" role="status">
          {at + 1}／{slides.length}
        </p>
      </header>
      {listing && (
        <nav className="present__chapters" aria-label="跳到">
          {chapters(slides, proposal).map((chapter, index, all) => (
            <button key={chapter.at} type="button" aria-current={at >= chapter.at && at < (all[index + 1]?.at ?? slides.length) ? 'true' : undefined} onClick={() => goTo(chapter.at)}>
              {chapter.label}
            </button>
          ))}
        </nav>
      )}
      <SwipeTrack
        at={at}
        count={slides.length}
        unit="頁"
        hidesNext={slide.kind === 'cover'}
        kindOf={(place) => slides[place].kind}
        labelOf={(place) => slideTitle(slides[place], proposal)}
        onStep={step}
      >
        {(place, edges) => (
          <SlideView
            slide={slides[place]}
            proposal={proposal}
            caseName={caseInfo.value?.name ?? ''}
            editable={editable}
            edges={edges}
            onStart={() => step(1)}
            onMark={mark}
            onChoose={choose}
            onExit={() => void leave()}
          />
        )}
      </SwipeTrack>
      {error && (
        <div className="present__error">
          <ErrorText message={error} />
        </div>
      )}
    </main>
  )
}

export default ProposalPresentPage
