import { useRef, useState } from 'react'
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router'
import { portfolioApi } from '../api/portfolio.ts'
import type { PairablePhoto, PortfolioAgreementInput, PortfolioConsent, PortfolioWork } from '../api/types.ts'
import ActionBar from '../components/ActionBar.tsx'
import DeleteConfirm from '../components/DeleteConfirm.tsx'
import ErrorText from '../components/ErrorText.tsx'
import PageHeader from '../components/PageHeader.tsx'
import ConsentBlock from '../components/portfolio/ConsentBlock.tsx'
import WorkCasePicker from '../components/portfolio/WorkCasePicker.tsx'
import WorkPhotoPicker from '../components/portfolio/WorkPhotoPicker.tsx'
import WorkPhotos from '../components/portfolio/WorkPhotos.tsx'
import WorkSpread from '../components/portfolio/WorkSpread.tsx'
import WorkTextFields from '../components/portfolio/WorkTextFields.tsx'
import { leaveQuietly } from '../lib/leaving.ts'
import { blankAgreement, workStatus } from '../lib/portfolio.ts'
import { countPhotos, draftFromCase, draftFromWork, draftProblem, emptyWork, maxWorkPhotos, previewOf, type WorkDraft, workInput } from '../lib/portfolioDraft.ts'
import { portfolioPath } from '../lib/portfolioPlaces.ts'
import { revealPanel } from '../lib/reveal.ts'
import { differs, useKeepTyping } from '../lib/unsavedEdits.ts'
import { useLoaded } from '../lib/useLoaded.ts'
import '../styles/portfolio.css'
import { errorMessage } from '../api/request.ts'

type Start = { work: PortfolioWork | null; draft: WorkDraft; caseId: number; casePhotos: PairablePhoto[]; consent: PortfolioConsent }

async function startOf(workId: number, caseId: number): Promise<Start> {
  const work = workId ? await portfolioApi.work(workId) : null
  const sourceId = work ? (work.caseId ?? 0) : caseId
  const source = sourceId ? await portfolioApi.source(sourceId) : null
  const draft = work ? draftFromWork(work) : source ? draftFromCase(source) : emptyWork
  return { work, draft, caseId: sourceId, casePhotos: source?.photos ?? [], consent: work?.consent ?? source?.consent ?? { state: 'unknown' } }
}

const startingAgreement = ({ state }: PortfolioConsent, work?: PortfolioWork | null) => work?.agreementDraft ?? (state === 'unknown' ? blankAgreement() : null)

function WorkEditor({ start }: { start: Start }) {
  const navigate = useNavigate()
  const { caseId, casePhotos } = start
  const [work, setWork] = useState(start.work)
  const [draft, setDraft] = useState(start.draft)
  const [saved, setSaved] = useState(start.draft)
  const [consent, setConsent] = useState(start.consent)
  const [agreement, setAgreement] = useState<PortfolioAgreementInput | null>(() => startingAgreement(start.consent, start.work))
  const [savedAgreement, setSavedAgreement] = useState(agreement)
  const [mode, setMode] = useState<'edit' | 'adding' | 'preview' | 'deleting'>('edit')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const consentBox = useRef<HTMLElement>(null)
  const agreed = consent.state === 'agreed'
  const published = work?.published ?? false

  function change(next: Partial<WorkDraft>) {
    setDraft((current) => ({ ...current, ...next }))
    setError('')
  }

  function show(changed: PortfolioWork) {
    setWork(changed)
    setConsent(changed.consent)
    const next = startingAgreement(changed.consent, changed)
    setAgreement(next)
    setSavedAgreement(next)
  }

  async function store(): Promise<PortfolioWork | null> {
    const problem = draftProblem(draft)
    if (problem) {
      setError(problem)
      return null
    }
    const input = workInput(draft, !agreed && differs(agreement, savedAgreement) ? agreement : null)
    const kept = work ? await portfolioApi.update(work.id, input) : await portfolioApi.create(caseId, input)
    setSavedAgreement(agreement)
    setWork(kept)
    setDraft(draftFromWork(kept))
    setSaved(draftFromWork(kept))
    return kept
  }

  async function attempt(label: string, act: () => Promise<boolean>): Promise<boolean> {
    setBusy(label)
    setError('')
    try {
      return await act()
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    } finally {
      setBusy('')
    }
  }

  const back = (notice: string) => leaveQuietly(() => navigate(portfolioPath, { replace: true, state: { notice } }))

  function saveDraft() {
    void attempt('儲存中…', async () => {
      const kept = await store()
      if (kept) {
        back(`✓ 已儲存「${kept.title}」`)
      }
      return kept !== null
    })
  }

  function publish() {
    if (!agreed && !agreement) {
      setError('業主不同意公開，不能發布')
      return
    }
    if (!agreed && (!agreement?.agreedBy.trim() || !agreement.agreedOn || !agreement.agreedHow)) {
      setMode('edit')
      setError('請記下誰同意公開、哪一天、怎麼同意')
      requestAnimationFrame(() => revealPanel(consentBox.current))
      return
    }
    void attempt('發布中…', async () => {
      const kept = await store()
      if (kept) {
        await portfolioApi.publish(kept.id, agreement ?? { agreedBy: '', agreedOn: '', agreedHow: '' })
        back(`✓ 已發布「${kept.title}」`)
      }
      return kept !== null
    })
  }

  async function changeWork(act: (id: number) => Promise<PortfolioWork>) {
    await attempt('處理中…', async () => {
      if (work) {
        show(await act(work.id))
      }
      return true
    })
  }

  const { form } = useKeepTyping({ value: { draft, agreement }, saved: { draft: saved, agreement: savedAgreement }, what: '作品', save: () => attempt('儲存中…', async () => (await store()) !== null) })

  const primary = published && agreed ? { label: '儲存', act: saveDraft } : { label: '發布', act: publish }
  const bar = (
    <ActionBar notice={<ErrorText message={error} reveal />}>
      {mode === 'preview' ? (
        <button type="button" className="button button--secondary" onClick={() => setMode('edit')}>
          回去編輯
        </button>
      ) : (
        <button type="button" className="button button--secondary" disabled={draft.photos.length === 0} onClick={() => setMode('preview')}>
          看成品
        </button>
      )}
      <button type="button" className="button button--primary" disabled={busy !== ''} onClick={primary.act}>
        {busy || primary.label}
      </button>
    </ActionBar>
  )

  if (mode === 'preview') {
    const { work: shown, photoSrc } = previewOf(draft)
    return (
      <main className="page page--with-bar page--wide share-page portfolio-share">
        <WorkSpread work={{ ...shown, title: shown.title || '作品名稱' }} photoSrc={photoSrc} />
        {bar}
      </main>
    )
  }

  const status = work && workStatus(work)
  const count = countPhotos(draft.photos)
  return (
    <main className="page page--with-bar page--wide">
      <PageHeader title={work ? '編輯作品' : '新作品'} backTo={portfolioPath} actions={status && <span className={`badge badge--${status.badge}`}>{status.text}</span>} />
      <form ref={form} className="stack work-form" noValidate onSubmit={(event) => event.preventDefault()}>
        <div className="work-form__photos">
          <WorkPhotos draft={draft} onChange={change} onAdd={() => setMode('adding')} />
          <p className="muted work-form__count">{count > 0 ? `${count} 張，點照片可以設封面、標施工前、換順序` : `最多 ${maxWorkPhotos} 張`}</p>
        </div>
        <div className="work-form__facts">
          <WorkTextFields draft={draft} onChange={change} />
          <ConsentBlock ref={consentBox} consent={consent} agreement={agreement} onChange={setAgreement} onWithdraw={work ? () => changeWork(portfolioApi.withdrawConsent) : undefined} />
          <div className="work-form__more">
            {!(published && agreed) && (
              <button type="button" className="button button--quiet button--small" disabled={busy !== ''} onClick={saveDraft}>
                先存草稿
              </button>
            )}
            {work?.visible && (
              <button type="button" className="button button--quiet button--small" disabled={busy !== ''} onClick={() => void changeWork(portfolioApi.unpublish)}>
                先下架
              </button>
            )}
            {work && mode !== 'deleting' && (
              <button type="button" className="button button--danger-text button--small" onClick={() => setMode('deleting')}>
                刪除作品
              </button>
            )}
          </div>
          {work && mode === 'deleting' && (
            <DeleteConfirm
              label={`「${work.title}」`}
              onDelete={async () => {
                await portfolioApi.remove(work.id)
                back(`已刪除「${work.title}」`)
              }}
              onCancel={() => setMode('edit')}
            />
          )}
        </div>
        {bar}
      </form>
      {mode === 'adding' && (
        <WorkPhotoPicker
          caseId={caseId}
          casePhotos={casePhotos}
          placed={draft.photos}
          room={maxWorkPhotos - count}
          onAdd={(added) => change({ photos: [...draft.photos, ...added] })}
          onClose={() => setMode('edit')}
        />
      )}
    </main>
  )
}

function PortfolioWorkPage() {
  const { workId } = useParams()
  const [params] = useSearchParams()
  const id = Number(workId) || 0
  const caseId = Number(params.get('case')) || 0
  const choosing = !workId && !params.has('case')
  const start = useLoaded(choosing ? null : `portfolio-work:${id}:${caseId}`, () => startOf(id, caseId))
  if (workId && !id) {
    return <Navigate to={portfolioPath} replace />
  }
  if (start.value) {
    return <WorkEditor key={`${id}:${caseId}`} start={start.value} />
  }
  return (
    <main className="page">
      <PageHeader title={workId ? '編輯作品' : '新作品'} backTo={portfolioPath} />
      {choosing ? <WorkCasePicker /> : start.error ? <ErrorText message={start.error} /> : <p className="muted">載入中…</p>}
    </main>
  )
}

export default PortfolioWorkPage
