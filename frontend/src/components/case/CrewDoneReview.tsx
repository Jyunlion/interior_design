import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import type { CrewAssignment } from '../../api/types.ts'
import {
  crewDoneConfirmedMessage,
  crewReviewState,
  crewReworkMessage,
  maxReworkNote,
  maxReworkPhotos,
  openPunchConfirmText,
  pastReworkRequest,
} from '../../lib/crewDoneReview.ts'
import { doneChangeReworkNote } from '../../lib/crewChanges.ts'
import { formatShortDateTime } from '../../lib/format.ts'
import { payTermsOf, payTermsText, payUnset } from '../../lib/crewPay.ts'
import { missingPhotoItems } from '../../lib/photoLists.ts'
import { shareUrl } from '../../lib/share.ts'
import ErrorText from '../ErrorText.tsx'
import LoadRetryNotice from '../LoadRetryNotice.tsx'
import { crewPayAnchor } from '../../lib/casePlaces.ts'
import CrewPayQuickEdit from '../CrewPayQuickEdit.tsx'
import MissingPhotosAsk from '../MissingPhotosAsk.tsx'
import PhotoLinks from '../PhotoLinks.tsx'
import PhotoUploader from '../PhotoUploader.tsx'
import CrewMemoForm from '../crews/CrewMemoForm.tsx'
import SavedLine from '../SavedLine.tsx'
import CrewDoneChangeNotice from './CrewDoneChangeNotice.tsx'
import StandardsReminder from './StandardsReminder.tsx'
import ReworkRequestFold from '../ReworkRequestFold.tsx'
import ShareActions from '../ShareActions.tsx'
import { useKeepTyping } from '../../lib/unsavedEdits.ts'
import { casePageApi } from '../../api/casePage.ts'
import { visitsApi } from '../../api/visits.ts'
import { photoUrl } from '../../api/fileUrls.ts'

type Run = (action: () => Promise<unknown>) => Promise<boolean>

type Props = { assignment: CrewAssignment; run: Run; payArrival?: string; onTelling?: (telling: boolean) => void }

type Reply = { title: string; message: (link: string) => string; token: string }

function ReworkForm({ assignment, run, onSent }: Props & { onSent: (note: string) => void }) {
  const [note, setNote] = useState(() => (assignment.doneChange ? doneChangeReworkNote(assignment.doneChange, maxReworkNote) : ''))
  const [photoIds, setPhotoIds] = useState<number[]>([])
  const [pending, setPending] = useState(0)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const { form } = useKeepTyping({ value: [note, photoIds], what: `請${assignment.trade}補做的地方` })

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const trimmed = note.trim()
    if (!trimmed) {
      setError('請寫要補做的地方')
      return
    }
    setBusy(true)
    const ok = await run(() => visitsApi.requestCrewRework(assignment.id, { note: trimmed, photoIds }))
    setBusy(false)
    if (ok) {
      onSent(trimmed)
    }
  }

  return (
    <form ref={form} className="stack" onSubmit={handleSubmit} aria-label="請師傅補做">
      <label className="field">
        <span>要補做的地方</span>
        <textarea
          className="input"
          rows={assignment.doneChange ? 6 : 3}
          maxLength={maxReworkNote}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="例：浴室門檻矽利康沒收邊，麻煩重打"
        />
      </label>
      <PhotoUploader
        caseId={assignment.caseId}
        photoIds={photoIds}
        onChange={(change) => setPhotoIds((ids) => change(ids).slice(0, maxReworkPhotos))}
        onPendingChange={setPending}
        full={photoIds.length >= maxReworkPhotos}
        addLabel={`拍要補做的地方（最多 ${maxReworkPhotos} 張）`}
        alt="補做照片"
      />
      <ErrorText message={error} />
      <div className="button-row button-row--split">
        <button type="submit" className="button button--primary" disabled={busy || pending > 0}>
          送出補做要求
        </button>
      </div>
    </form>
  )
}

function ReworkDetails({ assignment }: { assignment: CrewAssignment }) {
  const rework = assignment.rework
  if (!rework) {
    return null
  }
  return (
    <>
      <p className="pre-wrap">{rework.note}</p>
      <PhotoLinks ids={rework.photoIds} srcFor={photoUrl} alt={`${assignment.trade}補做照片`} />
    </>
  )
}

function OpenPunchConfirm({ assignment, text, onCancel, onConfirm }: { assignment: CrewAssignment; text: string; onCancel: () => void; onConfirm: () => void }) {
  return (
    <div className="notice notice--warning stack" role="alertdialog" aria-label="還有缺失未改善">
      <p>{text}</p>
      <Link className="button button--quiet button--small" to={`/cases/${assignment.caseId}?tab=punch`}>看{assignment.trade}的缺失</Link>
      <div className="button-row button-row--split">
        <button type="button" className="button button--secondary button--small" onClick={onCancel}>
          先不確認
        </button>
        <button type="button" className="button button--primary button--small" onClick={onConfirm}>
          仍要確認完工
        </button>
      </div>
    </div>
  )
}

function CrewDoneReview({ assignment, run, payArrival = '', onTelling }: Props) {
  const [reworking, setReworking] = useState(false)
  const [asking, setAsking] = useState<'photos' | 'punch' | null>(null)
  const [reply, setReply] = useState<Reply | null>(null)
  const [unprepared, setUnprepared] = useState<Omit<Reply, 'token'> | null>(null)
  const [askingPay, setAskingPay] = useState(false)
  const [answeredArrival, setAnsweredArrival] = useState('')
  const [memo, setMemo] = useState<{ text: string; saved: boolean } | null>(null)
  const state = crewReviewState(assignment)
  if (state === 'none') {
    return null
  }

  function clearReply() {
    setReply(null)
    onTelling?.(false)
    setUnprepared(null)
    setMemo(null)
    setAskingPay(false)
  }

  async function showReply(title: string, message: (link: string) => string) {
    setUnprepared(null)
    const link = await casePageApi.crewAssignmentLink(assignment.id).catch(() => null)
    if (link) {
      setReply({ title, message, token: link.token })
      onTelling?.(true)
    } else {
      setUnprepared({ title, message })
    }
  }

  const punchText = openPunchConfirmText(assignment.openPunchItems)

  const missingPhotos = missingPhotoItems(assignment.photoItems ?? [])
  const askingPhotos = asking === 'photos' && missingPhotos.length > 0
  const askingPunch = asking === 'punch'

  function ask(question: 'photos' | 'punch') {
    clearReply()
    setReworking(false)
    setAsking(question)
  }

  function confirmUnlessPunch() {
    if (punchText) {
      ask('punch')
      return
    }
    void confirm()
  }

  function askConfirm() {
    if (missingPhotos.length > 0) {
      ask('photos')
      return
    }
    confirmUnlessPunch()
  }

  function photosWaived() {
    if (punchText) {
      void run(() => Promise.resolve())
    }
    confirmUnlessPunch()
  }

  async function confirm() {
    setAsking(null)
    let written = ''
    const store = async () => {
      written = (await visitsApi.setCrewDoneConfirmed(assignment.id, { confirmed: true })).crewMemo ?? ''
    }
    if (await run(store)) {
      setReworking(false)
      setMemo(assignment.crewName ? { text: written, saved: false } : null)
      if (payUnset(assignment)) {
        setAskingPay(true)
      } else {
        await tellConfirmed()
      }
    }
  }

  function tellConfirmed(pay = '') {
    setAskingPay(false)
    return showReply('已確認完工，告訴師傅', (link) => crewDoneConfirmedMessage(assignment, link, pay))
  }

  async function payFilled(saved: CrewAssignment) {
    const terms = askingPay ? payTermsOf(saved) : null
    await run(() => Promise.resolve())
    if (terms) {
      await tellConfirmed(payTermsText(terms))
    }
  }

  async function skipPay() {
    if (await run(() => visitsApi.skipCrewPay(assignment.id))) {
      setAnsweredArrival(payArrival)
      if (askingPay) {
        await tellConfirmed()
      }
    }
  }

  async function undo() {
    clearReply()
    await run(() => visitsApi.setCrewDoneConfirmed(assignment.id, { confirmed: false }))
  }

  async function reopenForRework() {
    clearReply()
    if (await run(() => visitsApi.setCrewDoneConfirmed(assignment.id, { confirmed: false }))) {
      setReworking(true)
    }
  }

  async function acceptChange() {
    clearReply()
    await run(() => visitsApi.setCrewDoneConfirmed(assignment.id, { confirmed: true }))
  }

  const who = assignment.crewName || `${assignment.trade}師傅`
  const change = assignment.doneChange
  const rework = assignment.rework
  const payOpen = askingPay || (payArrival !== '' && payArrival !== answeredArrival)
  const pastRequest = pastReworkRequest(assignment)
  return (
    <section className="crew-review stack" aria-label="完工確認">
      {state === 'confirmed' && assignment.doneConfirmedAt && (
        <div className="row">
          <p className="crew-status crew-status--confirmed">✓ 已確認完工・{formatShortDateTime(assignment.doneConfirmedAt)}</p>
          <button type="button" className="button button--quiet button--small" onClick={() => void undo()}>
            取消確認
          </button>
        </div>
      )}
      {state === 'rework' && rework && (
        <div className="notice notice--warning stack">
          <strong>已請師傅補做・{formatShortDateTime(rework.requestedAt)}</strong>
          <ReworkDetails assignment={assignment} />
        </div>
      )}
      {state === 'pending' && (
        <>
          {rework?.doneAt ? (
            <div className="notice stack">
              <strong>
                {rework.doneBy} {formatShortDateTime(rework.doneAt)} 回報補做完成
              </strong>
              {rework.doneNote && <p className="pre-wrap">{rework.doneNote}</p>}
            </div>
          ) : null}
          <p className="crew-status crew-status--overdue">完工待確認</p>
        </>
      )}
      {change && <CrewDoneChangeNotice caseId={assignment.caseId} change={change} />}
      {change && state === 'confirmed' && (
        <div className="button-row">
          <button type="button" className="button button--primary button--small" onClick={() => void reopenForRework()}>
            取消確認，請師傅補做
          </button>
          <button type="button" className="button button--secondary button--small" onClick={() => void acceptChange()}>
            不用補做
          </button>
        </div>
      )}
      {pastRequest && <ReworkRequestFold label="當時請師傅補做" rework={pastRequest} photoSrc={photoUrl} />}
      {state !== 'confirmed' && <StandardsReminder standards={assignment.standards} />}
      {askingPhotos && state !== 'confirmed' && (
        <MissingPhotosAsk
          crew={assignment}
          items={missingPhotos}
          proceedLabel="仍要確認完工"
          cancelLabel="先不確認"
          onProceed={confirmUnlessPunch}
          onWaived={photosWaived}
          onAsked={() => void run(() => Promise.resolve())}
          onCancel={() => setAsking(null)}
        />
      )}
      {askingPunch && state !== 'confirmed' && (
        <OpenPunchConfirm assignment={assignment} text={punchText} onCancel={() => setAsking(null)} onConfirm={() => void confirm()} />
      )}
      {state !== 'confirmed' && !askingPhotos && !askingPunch && (
        <div className="button-row">
          {!reworking && (
            <button type="button" className={`button button--small ${change ? 'button--secondary' : 'button--primary'}`} onClick={askConfirm}>
              {change ? '不用補做，確認完工' : '確認完工'}
            </button>
          )}
          {state === 'pending' && !reworking && (
            <button type="button" className={`button button--small ${change ? 'button--primary' : 'button--secondary'}`} onClick={() => { clearReply(); setReworking(true) }}>
              請師傅補做
            </button>
          )}
          {reworking && (
            <button type="button" className="button button--quiet button--small" onClick={() => setReworking(false)}>
              取消
            </button>
          )}
        </div>
      )}
      {reworking && state === 'pending' && (
        <ReworkForm
          assignment={assignment}
          run={run}
          onSent={(note) => {
            setReworking(false)
            void showReply('已請師傅補做，傳給師傅', (link) => crewReworkMessage(assignment, note, link))
          }}
        />
      )}
      {state === 'confirmed' && payUnset(assignment) && (
        <div id={crewPayAnchor(assignment.id)} className="stack">
          {payOpen && <strong>填好工錢，{who}就能請款</strong>}
          <CrewPayQuickEdit
            key={payOpen ? 'asking' : 'later'}
            crew={assignment}
            who={who}
            sendsElsewhere
            startsOpen={payOpen}
            onSkip={payOpen ? () => void skipPay() : undefined}
            onSaved={(saved) => void payFilled(saved)}
          />
        </div>
      )}
      {reply && (
        <ShareActions reveal token={reply.token} title={reply.title} previewLabel="預覽師傅畫面" message={reply.message(shareUrl(reply.token))} />
      )}
      {memo && !memo.saved && !askingPay && state === 'confirmed' && (
        <CrewMemoForm assignmentId={assignment.id} crewName={assignment.crewName} initial={memo.text} skipLabel="不用" onSaved={(text) => setMemo({ text, saved: true })} onSkip={() => setMemo(null)} />
      )}
      <SavedLine text={memo?.saved ? '記下了，下次選師傅時會看到' : ''} />
      {unprepared && <LoadRetryNotice text={`「${unprepared.title}」的訊息沒準備好，還沒傳給師傅。`} onRetry={() => void showReply(unprepared.title, unprepared.message)} />}
    </section>
  )
}

export default CrewDoneReview
