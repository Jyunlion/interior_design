import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import type { Case, SurfaceInput, SurfaceSchedule } from '../api/types.ts'
import ErrorText from '../components/ErrorText.tsx'
import HelpFold from '../components/HelpFold.tsx'
import ListImport from '../components/ListImport.tsx'
import ListQuoteCard from '../components/ListQuoteCard.tsx'
import EmptySketch, { type SketchRow } from '../components/EmptySketch.tsx'
import DesignIcon from '../components/DesignIcon.tsx'
import PageHeader from '../components/PageHeader.tsx'
import NoticeStack from '../components/sheet/NoticeStack.tsx'
import SharedSpecsCard from '../components/sheet/SharedSpecsCard.tsx'
import SheetActionItem from '../components/sheet/SheetActionItem.tsx'
import SheetActions from '../components/sheet/SheetActions.tsx'
import SheetBar from '../components/sheet/SheetBar.tsx'
import SurfaceRoom from '../components/SurfaceRoom.tsx'
import { revealPanel, glideTo } from '../lib/reveal.ts'
import { finalEntry, finalPath } from '../lib/listEntry.ts'
import { quoteBackPath } from '../lib/quoteLinks.ts'
import { spaceBackPath } from '../lib/spacePaths.ts'
import { surfaceQuote, surfacesForQuote } from '../lib/surfaceQuote.ts'
import { suggestedInputs, suggestionKey, suggestSurfaces } from '../lib/surfaceSuggestions.ts'
import { useRowEditors } from '../lib/useRowEditors.ts'
import { isWideScreen, useWideScreen } from '../lib/useWideScreen.ts'
import { choiceSpec, choiceTitle, firstUnchosen, scheduleRooms, scheduleSummary, sharedSurfaceSpecs, surfaceKeys, surfaceLabels, surfaceRowKey, type SurfaceView } from '../lib/surfaces.ts'
import '../styles/needs.css'
import '../styles/surfaces.css'
import { casePageApi } from '../api/casePage.ts'
import { surfacesApi } from '../api/clientLists.ts'
import { errorMessage } from '../api/request.ts'

function linkedSurface(params: URLSearchParams): string | undefined {
  const surface = surfaceKeys.find((key) => key === params.get('surface'))
  return surface && surfaceRowKey({ space: params.get('room') ?? '', surface })
}

const sampleRows: SketchRow[] = [
  { name: '客廳 地板', detail: '橡木地板', end: '6.0 坪' },
  { name: '客廳 牆面', detail: '百合白乳膠漆', end: '12.1 坪' },
  { name: '主浴 牆面', detail: '霧面灰壁磚', end: '7.5 坪' },
]

function SurfacesPage() {
  const caseId = Number(useParams().caseId)
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const linkedFinish = Number(params.get('item')) || 0
  const [schedule, setSchedule] = useState<SurfaceSchedule | null>(null)
  const [caseData, setCaseData] = useState<Case | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    Promise.all([casePageApi.getSurfaces(caseId), casePageApi.getCase(caseId)])
      .then(([foundSchedule, foundCase]) => {
        if (active) {
          setSchedule(foundSchedule)
          setCaseData(foundCase)
        }
      })
      .catch((failure) => active && setError(errorMessage(failure)))
    return () => {
      active = false
    }
  }, [caseId])

  const editors = useRowEditors(linkedSurface(params))
  const wide = useWideScreen()
  const [opensAll] = useState(isWideScreen)
  const loaded = schedule !== null
  const linkedSpace = schedule?.finishes.find(({ id }) => id === linkedFinish)?.space ?? (loaded ? params.get('room') : null)
  const [firstLinked, setFirstLinked] = useState<string>()
  if (linkedSpace && !firstLinked) {
    setFirstLinked(linkedSpace)
  }
  useEffect(() => {
    if (loaded && firstLinked) {
      revealPanel(document.getElementById(`surfaces-${firstLinked}`))
    }
  }, [loaded, firstLinked])

  async function save(surfaces: SurfaceInput[]): Promise<boolean> {
    try {
      setSchedule(await surfacesApi.save(caseId, surfaces))
      setError('')
      return true
    } catch (failure) {
      setError(errorMessage(failure))
      return false
    }
  }

  function choose(next: SurfaceView) {
    const room = document.getElementById(`surfaces-${next.space}`)
    if (room instanceof HTMLDetailsElement) {
      room.open = true
    }
    if (!editors.isOpen(surfaceRowKey(next))) {
      editors.open(surfaceRowKey(next))
    }
    glideTo(document.getElementById(`surface-${surfaceRowKey(next)}`), { block: 'start' })
  }

  const header = <PageHeader title="面材表" icon={<DesignIcon shape="surfaces" />} backTo={spaceBackPath(params, caseId) ?? quoteBackPath(params, caseId) ?? (params.get('via') === 'final' ? finalPath(caseId, finalEntry(params)) : null) ?? `/cases/${caseId}?tab=${params.get('from') === 'selections' ? 'selections' : 'design'}`} />
  if (!schedule) {
    return (
      <main className="page">
        {header}
        {error ? <ErrorText message={error} /> : <p className="muted">載入中…</p>}
      </main>
    )
  }

  const rooms = scheduleRooms(schedule)
  const shared = sharedSurfaceSpecs(rooms)
  const upcoming = firstUnchosen(rooms)
  const help = (
    <HelpFold topic="數量怎麼算">
      地板和天花＝長 × 寬；牆面＝周長 × 天花高，扣掉門窗；踢腳＝周長，扣掉門寬。1 坪＝3.3058 m²，1 尺＝30.3 cm，都取到小數一位。損耗是裁切會浪費的量：10% 就是扣完之後再乘 1.1，寫多少由你決定，帶進報價的數量已經含損耗。
    </HelpFold>
  )
  return (
    <SheetActions>
      <main className="page page--with-bar page--wide desk">
        {header}
        <p className="sheet-case">{caseData?.name}</p>
        <ErrorText message={error} reveal />
        {rooms.length === 0 ? (
          <EmptySketch
            title="還沒量尺寸"
            rows={sampleRows}
            action={
              <Link className="button button--primary" to={`/cases/${caseId}/measurements`}>
                去量尺寸
              </Link>
            }
          />
        ) : (
          <>
            <div className="desk__side">
              <p className="surface-summary">{scheduleSummary(schedule)}</p>
              <ListImport
                name="從選材對上"
                openLabel="從選材對上"
                hint="照選材的位置和名稱猜的，貼錯面的取消勾選。"
                suggestions={suggestSurfaces(schedule)}
                keyOf={suggestionKey}
                line={({ surface, choice }) => (
                  <>
                    {surfaceLabels[surface]}：{choiceTitle(choice)}
                    <span className="muted">（{choiceSpec(choice)}）</span>
                  </>
                )}
                onAdd={(picked) => save(suggestedInputs(schedule, picked))}
                offeredIn="bar"
              />
              {upcoming && <SheetActionItem label={`選下一面：${upcoming.space} ${surfaceLabels[upcoming.surface]}`} order={4} main onSelect={() => choose(upcoming)} />}
              <SheetActionItem label="改丈量尺寸" order={5} onSelect={() => navigate(`/cases/${caseId}/measurements`)} />
              <NoticeStack>
                <ListQuoteCard list={surfaceQuote} caseId={caseId} listed={surfacesForQuote(schedule)} main={!upcoming} open />
              </NoticeStack>
              {wide && help}
            </div>
            <div className="desk__main">
              <SharedSpecsCard name="共用面材" shared={shared} />
              <div className="group surface-rooms">
                {rooms.map((room) => (
                  <SurfaceRoom key={room.space} caseId={caseId} room={room} schedule={schedule} rows={editors} shared={shared.specs} startsOpen={opensAll || rooms.length === 1 || room.space === firstLinked} onSave={save} />
                ))}
              </div>
              {!wide && help}
            </div>
          </>
        )}
        <SheetBar name="面材表" />
      </main>
    </SheetActions>
  )
}

export default SurfacesPage
