import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router'
import { neighborNoticeApi } from '../api/neighborNotice.ts'
import { errorMessage } from '../api/request.ts'
import type { NeighborNotice, NeighborNoticeInput, NeighborNoticeNoise, NoticeGap } from '../api/types.ts'
import ActionBar from '../components/ActionBar.tsx'
import ErrorText from '../components/ErrorText.tsx'
import LineShareLink from '../components/LineShareLink.tsx'
import LoadRetryNotice from '../components/LoadRetryNotice.tsx'
import MissingCasePage from '../components/MissingCasePage.tsx'
import PageHeader from '../components/PageHeader.tsx'
import PrintAtStore from '../components/PrintAtStore.tsx'
import NoticeNoise from '../components/wall/NoticeNoise.tsx'
import NoticeSheet, { type NoticeEdits } from '../components/wall/NoticeSheet.tsx'
import { GivenStatus, NoticeGaps } from '../components/wall/NoticeStatus.tsx'
import NoticeWords from '../components/wall/NoticeWords.tsx'
import PaperPreview from '../components/wall/PaperPreview.tsx'
import { usePickedPart } from '../components/wall/usePickedPart.ts'
import VisitSheet from '../components/schedule/VisitSheet.tsx'
import { todayInTaipei } from '../lib/format.ts'
import { noticeMessage, noticeText, tidied, type NoticeText } from '../lib/neighborNotice.ts'
import { usePageTitle } from '../lib/pageTitle.ts'
import { printWithPhotos } from '../lib/printWithPhotos.ts'
import { copyText } from '../lib/share.ts'
import { openDays } from '../lib/siteWall.ts'
import { differs } from '../lib/unsavedEdits.ts'
import { useLatestCallback } from '../lib/useLatestCallback.ts'
import { useLoaded } from '../lib/useLoaded.ts'
import { useWideScreen } from '../lib/useWideScreen.ts'
import { workTimes } from '../lib/workTimes.ts'
import { usePrintPage } from '../lib/usePrintPage.ts'
import { caseFormPath } from '../lib/casePlaces.ts'
import '../styles/site-wall.css'
import '../styles/neighbor-notice.css'

const title = '給鄰居的施工公告'
const typingPause = 600
const fillable: NoticeGap[] = ['contact', 'hours']

type Part = 'place' | 'noisy' | 'contact'

const partTitles: Record<Part, string> = { place: '公告上的地點', noisy: '會吵的日子', contact: '有事找誰' }

const backTo = (caseId: number) => `/cases/${caseId}?tab=schedule`

function withPicked(notice: NeighborNotice, picked: NeighborNoticeNoise[]): NeighborNotice {
  const noise = notice.noise.map((noisy) => {
    const choice = picked.findLast(({ trade }) => trade === noisy.key)
    return choice ? { ...noisy, on: choice.on, days: choice.days } : noisy
  })
  return { ...notice, noise }
}

function NoticeDesk({ caseId, notice: kept, onChange }: { caseId: number; notice: NeighborNotice; onChange: (notice: NeighborNotice) => void }) {
  const wide = useWideScreen()
  const { part, opener, pick, close } = usePickedPart<Part>()
  const [picked, setPicked] = useState<NeighborNoticeNoise[]>([])
  const notice = withPicked(kept, picked)
  const saved = noticeText(notice)
  const [text, setText] = useState(saved)
  const typed = tidied(text)
  const unsaved = differs(typed, saved)
  const [error, setError] = useState('')
  const [waiting, setWaiting] = useState(0)
  const [copied, setCopied] = useState<boolean | null>(null)
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  const { days, hours, saidDays } = workTimes(notice.workCalendar, notice.workHours)
  const noHours: NoticeGap[] = notice.workHours && !hours ? ['hours'] : []
  const complete = { ...notice, missing: [...notice.missing.filter((gap) => gap !== 'contact' || !typed.contactPhone), ...noHours] }
  const ready = complete.missing.length === 0
  usePageTitle(['施工公告', typed.place].filter(Boolean).join(' '))
  usePrintPage('@page { size: A4 portrait; margin: 12mm; }')

  function run(work: () => Promise<NeighborNotice>, failed = ''): Promise<boolean> {
    setWaiting((count) => count + 1)
    const result = queue.current.then(async () => {
      try {
        onChange(await work())
        setError('')
        return true
      } catch (failure) {
        setError(`${failed}${errorMessage(failure)}`)
        return false
      } finally {
        setWaiting((count) => count - 1)
      }
    })
    queue.current = result
    return result
  }

  function choose(words: NoticeText, noise: NeighborNoticeNoise[] = []): Promise<boolean> {
    const changed = (name: keyof NoticeText) => (words[name] === saved[name] ? null : words[name])
    const input: NeighborNoticeInput = { place: changed('place'), contactName: changed('contactName'), contactPhone: changed('contactPhone'), noise }
    return run(() => neighborNoticeApi.choose(caseId, input), '沒存到。')
  }

  async function chooseNoise(choice: NeighborNoticeNoise) {
    setPicked((waitingToSave) => [...waitingToSave, choice])
    await choose(typed, [choice])
    setPicked((waitingToSave) => waitingToSave.filter((other) => other !== choice))
  }

  const given = (keepsOld = false) => run(() => neighborNoticeApi.given(caseId, notice.key, keepsOld), keepsOld ? '' : '沒記下這次的公告，日期改了不會提醒你。')

  const saveTyped = useLatestCallback(() => (unsaved ? void choose(typed) : undefined))
  useEffect(() => {
    const pause = setTimeout(saveTyped, typingPause)
    return () => clearTimeout(pause)
  }, [text, saveTyped])

  async function print() {
    await printWithPhotos()
    await given()
  }

  async function copy() {
    const done = await copyText(message)
    setCopied(done)
    if (done) {
      await given()
    }
  }

  const message = ready ? noticeMessage(notice, typed) : ''
  const blocked = !ready || waiting > 0 || unsaved
  const shown = ready || (wide ? false : complete.missing.every((gap) => fillable.includes(gap)))
  const warnings = (
    <>
      {notice.ended && <p className="notice notice--warning">這個案子已經結束，日期改了不會再提醒你。</p>}
      {!ready && <NoticeGaps caseId={caseId} missing={complete.missing} />}
      {notice.given && notice.given.changes.length > 0 && !notice.ended && <GivenStatus given={notice.given} busy={waiting > 0} onKeep={() => void given(true)} />}
      {saidDays && (
        <p className="notice notice--warning">
          案件的可施工時間寫的是{saidDays}，施工日卻是{openDays(notice.workCalendar) || '每天都不施工'}。{days && '紙上照施工日印。'}
          <Link to={caseFormPath(caseId, 'site')}>去改成一樣的</Link>
        </p>
      )}
      {notice.sundayTrades.length > 0 && (
        <p className="notice notice--warning">{notice.sundayTrades.join('、')}有排週日施工，可是公告寫週日不施工。先問過管委會，或把那幾天改掉。</p>
      )}
    </>
  )
  const noise = notice.noise.length > 0 && <NoticeNoise noise={notice.noise} onChange={(choice) => void chooseNoise(choice)} />
  const words = (parts?: (keyof NoticeText)[]) => <NoticeWords text={text} saved={saved} places={notice.places} parts={parts} onType={setText} onSave={() => choose(typed)} />
  const sending = (
    <>
      {notice.given && notice.given.changes.length === 0 && !notice.ended && <GivenStatus given={notice.given} busy={waiting > 0} onKeep={() => void given(true)} />}
      {ready && (
        <section className="wall-options__part">
          <h2>LINE 文字</h2>
          <p className="notice-message">
            {message.split(/(\d+-\d+-\d+)/).map((part, index) => (index % 2 === 1 ? <span key={index} className="notice-message__phone">{part}</span> : part))}
          </p>
          <button type="button" className="button button--secondary" disabled={blocked} onClick={() => void copy()}>
            {copied ? '已複製' : '複製文字'}
          </button>
          {copied === false && <p className="hint">這台裝置不讓網頁複製，請長按上面的文字複製。</p>}
        </section>
      )}
      <PrintAtStore />
    </>
  )
  const edits: NoticeEdits = { place: pick('place'), noisy: pick('noisy'), contact: pick('contact'), period: { to: `/cases/${caseId}?tab=schedule` }, times: { to: caseFormPath(caseId, 'site') } }
  return (
    <main className="page page--wide page--with-bar desk wall-page">
      <PageHeader title={title} backTo={backTo(caseId)} />
      <div className="desk__side wall-options">
        {warnings}
        {!shown && !wide && words()}
        {wide && (
          <>
            {noise}
            {words()}
            {sending}
          </>
        )}
      </div>
      <div className="desk__main">
        {shown && (
          <PaperPreview unfinished={!ready}>
            <NoticeSheet notice={notice} text={typed} today={todayInTaipei()} edits={wide ? undefined : edits} />
          </PaperPreview>
        )}
      </div>
      {!wide && <div className="wall-options">{sending}</div>}
      {part && !wide && (
        <VisitSheet title={partTitles[part]} opener={opener} onClose={close}>
          <ErrorText message={error} />
          {part === 'noisy' ? noise : words(part === 'place' ? ['place'] : ['contactName', 'contactPhone'])}
        </VisitSheet>
      )}
      <ActionBar notice={<ErrorText message={error} />}>
        {!blocked && (
          <LineShareLink className="button button--secondary" message={message} onShared={() => void given()}>
            傳到 LINE
          </LineShareLink>
        )}
        <button type="button" className="button button--primary" disabled={blocked} onClick={() => void print()}>
          列印或存成 PDF
        </button>
      </ActionBar>
    </main>
  )
}

function NeighborNoticePage() {
  const caseId = Number(useParams().caseId)
  const load = useLoaded(`neighbor-notice:${caseId}`, () => neighborNoticeApi.get(caseId))
  if (load.missing) {
    return <MissingCasePage title={title} />
  }
  if (!load.value) {
    return (
      <main className="page">
        <PageHeader title={title} backTo={backTo(caseId)} />
        {load.phase === 'failed' ? <LoadRetryNotice text="公告的資料沒載入。" onRetry={load.reload} /> : <p className="muted">載入中…</p>}
      </main>
    )
  }
  return <NoticeDesk key={caseId} caseId={caseId} notice={load.value} onChange={load.set} />
}

export default NeighborNoticePage
