import { useState } from 'react'
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router'
import { firstMeetingApi } from '../api/firstMeeting.ts'
import { inspirationsApi } from '../api/inspirations.ts'
import type { FirstMeeting } from '../api/types.ts'
import ActionBar from '../components/ActionBar.tsx'
import ErrorText from '../components/ErrorText.tsx'
import LoadRetryNotice from '../components/LoadRetryNotice.tsx'
import MissingCasePage from '../components/MissingCasePage.tsx'
import PageHeader from '../components/PageHeader.tsx'
import PhotoChooser from '../components/stylePhotos/PhotoChooser.tsx'
import PhotoDeck from '../components/stylePhotos/PhotoDeck.tsx'
import StyleResult from '../components/stylePhotos/StyleResult.tsx'
import { firstMeetingPath } from '../lib/agendaPath.ts'
import { clientStyles, clientStylesText, reactionCountText } from '../lib/inspirationPicks.ts'
import { inspirationsPath, newInspirationsPath } from '../lib/inspirationPlaces.ts'
import { newestVersions, type ProposalLocation, starterProposal } from '../lib/proposals.ts'
import { fewestStylePhotos, type StyleReaction } from '../lib/stylePhotos.ts'
import { loadStylePhotosDraft, saveStylePhotosDraft, type StylePhotosDraft } from '../lib/stylePhotosDraft.ts'
import { allOf, useLoaded } from '../lib/useLoaded.ts'
import '../styles/style-photos.css'
import { casePageApi } from '../api/casePage.ts'
import { designApi } from '../api/design.ts'
import { errorMessage } from '../api/request.ts'
import { needsPath } from '../lib/casePlaces.ts'

function backPlace(from: string | null, caseId: number): { path: string; label: string } {
  switch (from) {
    case 'needs':
      return { path: needsPath(caseId), label: '回到需求清單' }
    case 'library':
      return { path: inspirationsPath, label: '回到靈感圖庫' }
    default:
      return { path: firstMeetingPath(caseId), label: '繼續問問題' }
  }
}

const proposalLocation: ProposalLocation = { putLikedPhotos: true }

function StartProposal({ caseId, liked }: { caseId: number; liked: number }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const navigate = useNavigate()

  async function start() {
    setBusy(true)
    setError('')
    try {
      const drafts = newestVersions(await casePageApi.listProposals(caseId)).filter(({ latest }) => latest.status === 'draft')
      const draft = drafts.map(({ latest }) => latest).toSorted((a, b) => b.id - a.id)[0] ?? (await designApi.createProposal(caseId, starterProposal()))
      void navigate(`/proposals/${draft.id}`, { state: proposalLocation })
    } catch (failure) {
      setError(errorMessage(failure))
      setBusy(false)
    }
  }

  if (liked === 0) {
    return (
      <Link className="group__link" to={`/cases/${caseId}?tab=proposals`}>
        <span className="group__title">做設計提案</span>
        <span aria-hidden="true">›</span>
      </Link>
    )
  }
  return (
    <>
      <button type="button" className="group__link style-propose" disabled={busy} aria-busy={busy} onClick={() => void start()}>
        <span className="group__main">
          <span className="group__title">做設計提案</span>
          <span className="muted">{busy ? '開啟中…' : `放入業主喜歡的 ${liked} 張`}</span>
        </span>
        <span aria-hidden="true">›</span>
      </button>
      <ErrorText message={error} />
    </>
  )
}

function StylePhotosPage() {
  const caseId = Number(useParams().caseId)
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const library = useLoaded('inspirations', inspirationsApi.list)
  const meeting = useLoaded(`first-meeting:${caseId}`, () => firstMeetingApi.get(caseId))
  const [draft, setDraft] = useState(() => loadStylePhotosDraft(caseId))
  const [restarting, setRestarting] = useState(false)
  const [saved, setSaved] = useState<FirstMeeting | null>(null)
  const from = params.get('from')
  const view = params.get('view')
  const back = backPlace(from, caseId)
  const loading = allOf([library, meeting])

  function pathOf(next: '' | 'look' | 'result'): string {
    return `?${new URLSearchParams([...(from ? [['from', from]] : []), ...(next ? [['view', next]] : [])])}`
  }

  function keep(next: StylePhotosDraft | null) {
    saveStylePhotosDraft(caseId, next)
    setDraft(next)
  }

  function finish() {
    meeting.reload()
    void navigate(pathOf('result'), { replace: true })
    window.scrollTo({ top: 0 })
  }

  function mark(current: StylePhotosDraft, id: number, reaction: StyleReaction) {
    const marks = [...current.marks, { id, reaction }]
    keep({ ...current, marks })
    if (marks.length === current.photos.length) {
      finish()
    }
  }

  function lookAgain(current: StylePhotosDraft) {
    if (current.marks.length === current.photos.length) {
      keep({ ...current, marks: current.marks.slice(0, -1) })
    }
    void navigate(pathOf('look'), { replace: view === 'result' })
  }

  const header = (
    <>
      <PageHeader title="一起看照片" backTo={view === 'result' && !saved ? pathOf('') : back.path} />
      {meeting.value && <p className="muted">{meeting.value.case.name}</p>}
    </>
  )

  if (meeting.missing) {
    return <MissingCasePage title="一起看照片" />
  }

  if (saved) {
    return (
      <main className="page page--with-bar">
        {header}
        <section className="card stack" role="status">
          <h2 className="section-title">✓ 已存到「{saved.case.name}」</h2>
          <p>{reactionCountText(saved.photos)}</p>
          {clientStylesText(clientStyles(saved)) && <p>{clientStylesText(clientStyles(saved))}</p>}
        </section>
        <ul className="group">
          {from !== 'needs' && (
            <li>
              <Link className="group__link" to={needsPath(caseId)}>
                <span className="group__title">看需求清單</span>
                <span aria-hidden="true">›</span>
              </Link>
            </li>
          )}
          <li>
            <StartProposal caseId={caseId} liked={saved.photos.filter(({ inspirationId, reaction }) => reaction === 'like' && library.value?.photos.some(({ id, withoutConsent }) => id === inspirationId && !withoutConsent)).length} />
          </li>
        </ul>
        <ActionBar>
          <Link className="button button--primary" to={back.path}>
            {back.label}
          </Link>
        </ActionBar>
      </main>
    )
  }

  if (view && (!draft || (view === 'result' && draft.marks.length === 0))) {
    return <Navigate to={pathOf('')} replace />
  }

  if (draft && view === 'look') {
    if (draft.marks.length === draft.photos.length) {
      return <Navigate to={pathOf('result')} replace />
    }
    return (
      <PhotoDeck
        draft={draft}
        onMark={(id, reaction) => mark(draft, id, reaction)}
        onUndo={() => keep({ ...draft, marks: draft.marks.slice(0, -1) })}
        onEnd={() => (draft.marks.length > 0 ? finish() : void navigate(pathOf(''), { replace: true }))}
      />
    )
  }

  if (draft && view === 'result') {
    return (
      <main className="page page--with-bar">
        {header}
        {meeting.value ? (
          <StyleResult
            caseId={caseId}
            meeting={meeting.value}
            library={library.value?.photos ?? []}
            draft={draft}
            onCorrect={(id, reaction) => keep({ ...draft, marks: draft.marks.map((current) => (current.id === id ? { id, reaction } : current)) })}
            onDraft={(change) => keep({ ...draft, ...change })}
            onLookAgain={() => lookAgain(draft)}
            onSaved={(stored) => {
              keep(null)
              setSaved(stored)
              window.scrollTo({ top: 0 })
            }}
          />
        ) : meeting.phase === 'failed' ? (
          <LoadRetryNotice text={`看過的 ${draft.marks.length} 張先存在這台裝置，連上網路再存到案件。`} onRetry={meeting.reload} />
        ) : (
          <p className="muted">載入中…</p>
        )}
      </main>
    )
  }

  if (draft && draft.marks.length > 0) {
    const left = draft.photos.length - draft.marks.length
    return (
      <main className="page page--with-bar">
        {header}
        <section className="card stack">
          <h2 className="section-title">
            看了 {draft.marks.length}／{draft.photos.length} 張，還沒存到案件
          </h2>
          <div className="tape__track" aria-hidden="true">
            <div className="tape__fill" style={{ width: `${(draft.marks.length / draft.photos.length) * 100}%` }} />
            <div className="tape__ticks" />
          </div>
          {left > 0 && (
            <Link className="button button--secondary" to={pathOf('result')}>
              先看結果
            </Link>
          )}
        </section>
        <ActionBar status={restarting ? `剛才看的 ${draft.marks.length} 張會清掉` : undefined} statusTone="due">
          <button type="button" className="button button--secondary" onClick={() => setRestarting(!restarting)}>
            {restarting ? '不重來' : '重新開始'}
          </button>
          {restarting ? (
            <button
              type="button"
              className="button button--danger"
              onClick={() => {
                keep(null)
                setRestarting(false)
              }}
            >
              確定重新開始
            </button>
          ) : left > 0 ? (
            <button type="button" className="button button--primary" onClick={() => lookAgain(draft)}>
              繼續看 {left} 張
            </button>
          ) : (
            <Link className="button button--primary" to={pathOf('result')}>
              看結果
            </Link>
          )}
        </ActionBar>
      </main>
    )
  }

  const photos = library.value?.photos ?? []
  return (
    <main className="page page--with-bar">
      {header}
      {loading.phase === 'loading' && <p className="muted">載入中…</p>}
      {loading.phase === 'failed' && <LoadRetryNotice text={library.error || meeting.error} onRetry={loading.reload} />}
      {library.value && meeting.value && photos.length < fewestStylePhotos && (
        <>
          <p className="empty">{photos.length > 0 ? `圖庫只有 ${photos.length} 張，` : '圖庫還沒有照片，'}加到 {fewestStylePhotos} 張就能一起看。</p>
          <Link className="button button--primary button--block" to={newInspirationsPath}>
            加照片到圖庫
          </Link>
        </>
      )}
      {library.value && meeting.value && photos.length >= fewestStylePhotos && (
        <PhotoChooser
          library={photos}
          seen={meeting.value.photos}
          onStart={(chosen) => {
            keep({ photos: chosen, marks: [], corrected: {}, replace: false })
            void navigate(pathOf('look'))
          }}
        />
      )}
    </main>
  )
}

export default StylePhotosPage
