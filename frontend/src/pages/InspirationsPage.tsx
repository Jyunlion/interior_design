import { useRef, useState, type ChangeEvent } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import { inspirationsApi } from '../api/inspirations.ts'
import type { Inspiration, InspirationLibrary } from '../api/types.ts'
import ActionBar from '../components/ActionBar.tsx'
import AppNav from '../components/AppNav.tsx'
import ChooseCaseSheet from '../components/ChooseCaseSheet.tsx'
import ErrorText from '../components/ErrorText.tsx'
import InspirationBoard from '../components/InspirationBoard.tsx'
import InspirationFilters from '../components/InspirationFilters.tsx'
import InspirationTagSheet from '../components/InspirationTagSheet.tsx'
import InspirationViewer from '../components/InspirationViewer.tsx'
import LibrarySwitch from '../components/LibrarySwitch.tsx'
import EmptySketch from '../components/EmptySketch.tsx'
import SketchTiles, { type SketchTile } from '../components/SketchTiles.tsx'
import PageHeader from '../components/PageHeader.tsx'
import { stylePhotosPath } from '../lib/agendaPath.ts'
import { handOverChosenPhotos } from '../lib/inspirationBatch.ts'
import { inspirationPath, newInspirationsPath } from '../lib/inspirationPlaces.ts'
import { everyInspiration, filterInspirations, newestFirst, type InspirationFilter } from '../lib/inspirations.ts'
import { useTileGrid } from '../lib/tileGrid.ts'
import { useLoaded } from '../lib/useLoaded.ts'
import { useWideScreen } from '../lib/useWideScreen.ts'
import '../styles/library-bar.css'
import '../styles/library-desk.css'

type PageState = { notice?: string; added?: number[]; opened?: boolean } | null

const nearlyFull = 0.9

const sampleTiles: SketchTile[] = [
  { fill: 'linear-gradient(#efe7d8 0 60%, #c89f72 60%)', name: '客廳', detail: '日式' },
  { fill: 'linear-gradient(#9cae9a 0 65%, #7a5539 65%)', name: '臥室', detail: '自然' },
  { fill: 'linear-gradient(#dfe1df 0 55%, #3d4443 55%)', name: '廚房', detail: '現代' },
]

function InspirationsPage() {
  const library = useLoaded('inspirations', inspirationsApi.list)
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const state = useLocation().state as PageState
  const [filter, setFilter] = useState(everyInspiration)
  const [selected, setSelected] = useState<number[] | null>(null)
  const [tagging, setTagging] = useState(false)
  const [choosingCase, setChoosingCase] = useState(false)
  const [notice, setNotice] = useState(state?.notice ?? '')
  const [added] = useState(state?.added ?? [])
  const photos = newestFirst(library.value?.photos ?? [], added)
  const limit = library.value?.limit ?? 0
  const matching = filterInspirations(photos, filter)
  const openId = Number(params.get('photo'))
  const opened = photos.find(({ id }) => id === openId)
  const browsed = matching.some(({ id }) => id === openId) ? matching : photos
  const place = browsed.findIndex(({ id }) => id === openId)
  const wide = useWideScreen()
  const [enlarged, setEnlarged] = useState(false)
  const beside = wide && !enlarged
  const board = useRef<HTMLUListElement>(null)
  const keepPlace = useTileGrid({ grid: board, opened: opened?.id ?? null, enabled: beside && !selected, onClose: close })

  function show(photo: Inspiration) {
    if (!opened) {
      keepPlace(photo.id)
    }
    navigate(inspirationPath(photo.id), { replace: opened !== undefined, state: { opened: opened ? state?.opened : true } })
  }

  function close() {
    keepPlace(openId)
    setEnlarged(false)
    if (state?.opened) {
      navigate(-1)
    } else {
      setParams({}, { replace: true })
    }
  }

  function replacePhotos(change: (current: Inspiration[]) => Inspiration[]) {
    if (library.value) {
      library.set({ ...library.value, photos: change(library.value.photos) })
    }
  }

  function toggle({ id }: Inspiration) {
    setSelected((current) => (current?.includes(id) ? current.filter((other) => other !== id) : [...(current ?? []), id]))
  }

  function refilter(next: InspirationFilter) {
    setNotice('')
    setFilter(next)
  }

  function tagged(updated: InspirationLibrary) {
    library.set(updated)
    setNotice(`✓ ${selected?.length} 張加好標籤`)
    setTagging(false)
    setSelected(null)
  }

  function startSelecting() {
    if (opened) {
      close()
    }
    setNotice('')
    setSelected([])
  }

  function choose(event: ChangeEvent<HTMLInputElement>) {
    handOverChosenPhotos(Array.from(event.target.files ?? []))
    navigate(newInspirationsPath)
  }

  const addPhotos = (
    <label className={`button button--primary inspirations__add${wide && photos.length > 0 ? ' button--small' : ''}`}>
      ＋ 加照片
      <input className="visually-hidden" type="file" accept="image/*" multiple onChange={choose} />
    </label>
  )

  return (
    <main className={`page page--with-bar page--wide inspirations${opened ? ' desk desk--right' : ''}`}>
      <PageHeader title="靈感圖庫" />
      <LibrarySwitch />
      <div className="desk__main">
        {library.phase === 'loading' && <p className="muted">載入中…</p>}
        <ErrorText message={library.error} />
        {photos.length > 0 && (
          <>
            <InspirationFilters photos={photos} filter={filter} onChange={refilter} />
            <div className="inspirations__count">
              <span className="muted" role="status">
                {notice || (selected ? '點照片來選' : limit > 0 && photos.length >= limit * nearlyFull ? `${photos.length} 張，最多 ${limit} 張` : `${matching.length} 張`)}
              </span>
              {!selected && (
                <div className="button-row">
                  <button type="button" className="button button--quiet button--small" onClick={() => setChoosingCase(true)}>
                    和業主一起看
                  </button>
                  <button type="button" className="button button--quiet button--small" onClick={startSelecting}>
                    選取
                  </button>
                  {wide && addPhotos}
                </div>
              )}
            </div>
            {matching.length === 0 ? <p className="empty">沒有符合的照片。</p> : <InspirationBoard photos={matching} selected={selected ?? undefined} current={opened?.id} ref={board} onTap={selected ? toggle : show} />}
          </>
        )}
        {library.value && photos.length === 0 && <EmptySketch title="還沒有照片" action={addPhotos}><SketchTiles tiles={sampleTiles} /></EmptySketch>}
      </div>
      <div className="desk__side">
        {opened && (
          <InspirationViewer
            key={opened.id}
            photo={opened}
            previous={browsed[place - 1]}
            next={browsed[place + 1]}
            onShow={show}
            onChanged={(changed) => replacePhotos((current) => current.map((photo) => (photo.id === changed.id ? changed : photo)))}
            onDeleted={(gone) => {
              close()
              replacePhotos((current) => current.filter(({ id }) => id !== gone.id))
            }}
            onClose={wide && enlarged ? () => setEnlarged(false) : close}
            beside={beside}
            onEnlarge={() => setEnlarged(true)}
          />
        )}
      </div>
      {selected ? (
        <ActionBar>
          <button type="button" className="button button--secondary" onClick={() => setSelected(null)}>
            取消
          </button>
          <button type="button" className="button button--primary" disabled={selected.length === 0} onClick={() => setTagging(true)}>
            {selected.length > 0 ? `${selected.length} 張加標籤` : '加標籤'}
          </button>
        </ActionBar>
      ) : (
        <>
          {!wide && photos.length > 0 && <div className="library-bar">{addPhotos}</div>}
          <AppNav />
        </>
      )}
      {tagging && selected && <InspirationTagSheet ids={selected} onTagged={tagged} onClose={() => setTagging(false)} />}
      {choosingCase && <ChooseCaseSheet title="和哪一案的業主看" onChoose={(caseId) => navigate(stylePhotosPath(caseId, 'library'))} onClose={() => setChoosingCase(false)} />}
    </main>
  )
}

export default InspirationsPage
