import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { openSiteWall } from '../api/siteWall.ts'
import type { SiteWallDesk } from '../api/types.ts'
import ActionBar from '../components/ActionBar.tsx'
import LoadRetryNotice from '../components/LoadRetryNotice.tsx'
import MissingCasePage from '../components/MissingCasePage.tsx'
import PageHeader from '../components/PageHeader.tsx'
import PrintAtStore from '../components/PrintAtStore.tsx'
import TradeIcon from '../components/TradeIcon.tsx'
import VisitSheet from '../components/schedule/VisitSheet.tsx'
import PaperPreview from '../components/wall/PaperPreview.tsx'
import type { WallEdits } from '../components/wall/SheetParts.tsx'
import TradeSheets from '../components/wall/TradeSheets.tsx'
import WallLinkControl from '../components/wall/WallLinkControl.tsx'
import WallNotes from '../components/wall/WallNotes.tsx'
import WholeSiteSheet from '../components/wall/WholeSiteSheet.tsx'
import { usePickedPart } from '../components/wall/usePickedPart.ts'
import { caseFormPath } from '../lib/casePlaces.ts'
import { todayInTaipei } from '../lib/format.ts'
import { neighborNoticePath } from '../lib/neighborNoticePath.ts'
import { usePageTitle } from '../lib/pageTitle.ts'
import { printWithPhotos } from '../lib/printWithPhotos.ts'
import { onSiteToday, openLists, placeOnPaper, printedNotes, publicNotes, tradesToPrint } from '../lib/siteWall.ts'
import { useLoaded } from '../lib/useLoaded.ts'
import { usePrintPage } from '../lib/usePrintPage.ts'
import { useWideScreen } from '../lib/useWideScreen.ts'
import '../styles/site-wall.css'

const title = '印施工單貼工地'
const maxPlace = 30

type Part = 'place' | 'notes' | 'code'

const partTitles: Record<Part, string> = { place: '工地名稱', notes: '印哪幾條須知', code: 'QR code' }

function toggled<T>(chosen: ReadonlySet<T>, item: T): Set<T> {
  const next = new Set(chosen)
  if (!next.delete(item)) {
    next.add(item)
  }
  return next
}

function SheetChip({ name, on, icon = false, onToggle }: { name: string; on: boolean; icon?: boolean; onToggle: () => void }) {
  return (
    <button type="button" className={`chip-link${on ? ' chip-link--active' : ''}`} aria-pressed={on} onClick={onToggle}>
      {icon && <TradeIcon trade={name} size="small" />}
      {name}
    </button>
  )
}

function SiteWall({ desk, backTo, onChange }: { desk: SiteWallDesk; backTo: string; onChange: (desk: SiteWallDesk) => void }) {
  const { case: caseData, notes, studio, link } = desk
  const today = todayInTaipei()
  const wide = useWideScreen()
  const { part, opener, open, pick, close } = usePickedPart<Part>()
  const trades = tradesToPrint(desk.trades)
  const [whole, setWhole] = useState(true)
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set())
  const [ticked, setTicked] = useState<ReadonlySet<number>>(() => publicNotes(notes))
  const [place, setPlace] = useState(() => placeOnPaper(caseData))
  const [withPlans, setWithPlans] = useState(true)
  const picked = trades.filter(({ trade }) => chosen.has(trade))
  const papers = Number(whole) + picked.length
  const waiting = picked.filter((trade) => openLists(trade) || trade.standardsHeld)
  const over = Boolean(caseData.acceptedAt || caseData.archivedAt)
  usePageTitle(['施工單', place].filter(Boolean).join(' '))

  usePrintPage('@page { size: A4 portrait; margin: 12mm; }')

  const { workCalendar } = desk
  const working = trades.filter(({ visits }) => onSiteToday(visits, workCalendar, today)).map(({ trade }) => trade)
  const wallNotes = <WallNotes caseId={caseData.id} notes={notes} ticked={ticked} onToggle={(index) => setTicked(toggled(ticked, index))} />
  const placeField = (
    <label className="field">
      <span>紙上寫的工地名稱</span>
      <input className="input" value={place} maxLength={maxPlace} onChange={(event) => setPlace(event.target.value)} />
    </label>
  )
  const plansChoice = picked.some(({ plans }) => plans?.length) && (
    <label className="checkbox">
      <input type="checkbox" checked={withPlans} onChange={() => setWithPlans(!withPlans)} />
      印標了位置的圖面
    </label>
  )
  const linkControl = <WallLinkControl caseId={caseData.id} link={link} onChange={(next) => onChange({ ...desk, link: next })} />
  const others = (
    <>
      <Link className="wall-options__other" to={neighborNoticePath(caseData.id)}>
        貼電梯、給管委會的公告 ›
      </Link>
      {wide && linkControl}
      <PrintAtStore />
    </>
  )
  const edits: WallEdits = {
    place: pick('place'),
    notes: pick('notes'),
    code: pick('code'),
    dates: { to: `/cases/${caseData.id}?tab=schedule` },
    times: { to: caseFormPath(caseData.id, 'site') },
    contact: { to: '/studio/contact' },
  }
  const paperEdits = wide ? undefined : edits
  const unprinted = notes.length - printedNotes(notes, ticked).length

  return (
    <main className="page page--wide page--with-bar desk wall-page">
      <PageHeader title={title} backTo={backTo} />
      <div className="desk__side wall-options">
        <section className="wall-options__part">
          <h2>要印哪幾張</h2>
          <div className="chip-row" role="group" aria-label="要印哪幾張">
            <SheetChip name="整個工地" on={whole} onToggle={() => setWhole(!whole)} />
            {trades.map(({ trade }) => (
              <SheetChip key={trade} name={trade} icon on={chosen.has(trade)} onToggle={() => setChosen(toggled(chosen, trade))} />
            ))}
          </div>
          {working.length > 0 && (
            <p>
              今天在做：<strong>{working.join('、')}</strong>
            </p>
          )}
          {trades.length === 0 && (
            <p className="muted">
              {desk.trades.length > 0 ? '排好的工班都做完了。' : '還沒排工班，紙上不會有日期。'}
              <Link to={`/cases/${caseData.id}?tab=schedule`}>去排工班</Link>
            </p>
          )}
        </section>
        {over && <p className="notice notice--warning">這個案子已經結束，掃 QR code 不會再看到日期。</p>}
        {!studio.phone && (
          <p className="notice notice--warning">
            紙上沒有你的電話。<Link to="/studio/contact">去填電話</Link>
          </p>
        )}
        {waiting.map((trade) => (
          <p key={trade.trade} className="notice notice--warning">
            {trade.trade}：
            {[openLists(trade) && `${openLists(trade)}還沒定案的先不印`, trade.standardsHeld && `${trade.standardsHeld} 條施工要求像密碼或鑰匙，沒印`].filter(Boolean).join('；')}
          </p>
        ))}
        {wide && (
          <>
            {whole && wallNotes}
            <section className="wall-options__part">
              {placeField}
              {plansChoice}
            </section>
            {others}
          </>
        )}
      </div>
      <div className="desk__main">
        {papers === 0 ? (
          <p className="muted">先選要印哪一張。</p>
        ) : (
          <PaperPreview>
            {whole && <WholeSiteSheet desk={desk} place={place.trim()} notes={printedNotes(notes, ticked)} today={today} edits={paperEdits} />}
            {picked.map((trade) => (
              <TradeSheets key={trade.trade} desk={desk} trade={trade} place={place.trim()} withPlans={withPlans} today={today} edits={paperEdits} />
            ))}
          </PaperPreview>
        )}
      </div>
      {!wide && (
        <div className="wall-options">
          {plansChoice}
          <ul className="group wall-side-rows">
            {whole && (
              <li>
                <button type="button" className="list__button" onClick={(event) => open('notes', event.currentTarget)}>
                  <span className="group__title">工地須知</span>
                  <span className={unprinted > 0 ? 'text-warning' : 'muted'}>{notes.length === 0 ? '還沒寫' : unprinted > 0 ? `${unprinted} 條先不印` : '都印'}</span>
                </button>
              </li>
            )}
            <li>
              <button type="button" className="list__button" onClick={(event) => open('code', event.currentTarget)}>
                <span className="group__title">QR code</span>
                <span className="muted">{link.token ? '印在紙上' : '不印'}</span>
              </button>
            </li>
          </ul>
          {others}
        </div>
      )}
      {part && !wide && (
        <VisitSheet title={partTitles[part]} opener={opener} onClose={close}>
          {part === 'place' ? placeField : part === 'notes' ? wallNotes : linkControl}
        </VisitSheet>
      )}
      <ActionBar>
        <button type="button" className="button button--primary" disabled={papers === 0} onClick={() => void printWithPhotos()}>
          列印或存成 PDF
        </button>
      </ActionBar>
    </main>
  )
}

function SiteWallPage() {
  const caseId = Number(useParams().caseId)
  const [params] = useSearchParams()
  const backTo = `/cases/${caseId}?tab=${params.get('from') === 'schedule' ? 'schedule' : 'logs'}`
  const load = useLoaded(`site-wall:${caseId}`, () => openSiteWall(caseId))
  if (load.missing) {
    return <MissingCasePage title={title} />
  }
  if (!load.value) {
    return (
      <main className="page">
        <PageHeader title={title} backTo={backTo} />
        {load.phase === 'failed' ? <LoadRetryNotice text="施工單的資料沒載入。" onRetry={load.reload} /> : <p className="muted">載入中…</p>}
      </main>
    )
  }
  return <SiteWall key={caseId} desk={load.value} backTo={backTo} onChange={load.set} />
}

export default SiteWallPage
