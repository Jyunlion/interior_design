import { useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { materialsApi } from '../api/materials.ts'
import type { Material } from '../api/types.ts'
import AppNav from '../components/AppNav.tsx'
import BoardLink from '../components/board/BoardLink.tsx'
import ErrorText from '../components/ErrorText.tsx'
import LibrarySwitch from '../components/LibrarySwitch.tsx'
import { MaterialCard, MaterialList } from '../components/MaterialBrowser.tsx'
import MaterialEditor from '../components/MaterialEditor.tsx'
import EmptySketch from '../components/EmptySketch.tsx'
import SketchTiles, { type SketchTile } from '../components/SketchTiles.tsx'
import PageHeader from '../components/PageHeader.tsx'
import { borrowedPath } from '../lib/borrowedPath.ts'
import { libraryBoardPath } from '../lib/boardPaths.ts'
import { leaveQuietly } from '../lib/leaving.ts'
import { inKeptOrder, keepMaterialPlace, useKeptMaterialPlace } from '../lib/materialPlace.ts'
import { besideMaterialsPath, materialPath, materialsPath, newMaterialPath } from '../lib/materials.ts'
import { useTileGrid } from '../lib/tileGrid.ts'
import { useLoaded } from '../lib/useLoaded.ts'
import { useWideScreen } from '../lib/useWideScreen.ts'
import '../styles/library-desk.css'

const sampleTiles: SketchTile[] = [
  { fill: 'repeating-linear-gradient(90deg, #c89f72 0 22px, #b98e60 22px 24px)', name: '橡木地板', detail: 'NT$ 4,200' },
  { fill: 'conic-gradient(from 90deg at 2px 2px, #a5aaa8 25%, #8d9391 0) 0 0 / 30px 30px', name: '霧面灰磚', detail: 'NT$ 2,600' },
  { fill: 'repeating-linear-gradient(90deg, #7a5539 0 22px, #6a472d 22px 24px)', name: '胡桃木皮', detail: 'NT$ 1,800' },
]

function MaterialsPage() {
  const library = useLoaded('materials', materialsApi.list)
  const navigate = useNavigate()
  const wide = useWideScreen()
  const [params] = useSearchParams()
  const item = params.get('item')
  const adding = item === 'new'
  const grid = useRef<HTMLUListElement>(null)
  const place = useKeptMaterialPlace(grid, library.value !== null)
  const [find, setFind] = useState(place.find)
  const materials = useMemo(() => library.value && inKeptOrder(library.value, place.order), [library.value, place.order])
  const known = materials?.find(({ id }) => String(id) === item)
  const opened = known !== undefined || adding
  const keepPlace = useTileGrid({ grid, opened: opened ? (known?.id ?? 0) : null, enabled: wide, onClose: close })

  function close() {
    if (known) {
      keepPlace(known.id)
    }
    void navigate(materialsPath, { replace: true })
  }

  const put = (stored: Material) => library.set([stored, ...(materials ?? []).filter(({ id }) => id !== stored.id)])
  const replace = (stored: Material) => library.set((materials ?? []).map((one) => (one.id === stored.id ? stored : one)))

  const empty = materials?.length === 0
  const add = (
    <Link
      className={empty ? 'button button--primary button--block' : 'button button--secondary'}
      to={wide ? besideMaterialsPath('new') : newMaterialPath}
      replace={opened}
      onClick={() => !wide && keepMaterialPlace(find, materials ?? [])}
    >
      ＋ 新增材料
    </Link>
  )

  return (
    <main className={`page page--with-bar page--wide materials${opened ? ' desk desk--right materials--opened' : ''}`}>
      <PageHeader title={!opened || wide ? '材料庫' : adding ? '新增材料' : '材料'} backTo={!opened || wide ? undefined : materialsPath} actions={
          (!opened || wide) && (
            <>
              <Link className="button button--secondary button--small" to={borrowedPath}>
                借來的樣品
              </Link>
              {materials?.some(({ photoIds }) => photoIds.length > 0) && <BoardLink to={libraryBoardPath} />}
            </>
          )
        } />
      <LibrarySwitch />
      <div className="desk__main">
        <MaterialList
          ref={grid}
          materials={materials}
          waiting={library.error ? <ErrorText message={library.error} /> : <p className="muted">載入中…</p>}
          find={find}
          onFind={setFind}
          action={add}
          empty={<EmptySketch title="還沒有材料" action={add}><SketchTiles tiles={sampleTiles} /></EmptySketch>}
          renderTile={(material) => (
            <Link
              className="material-card"
              data-tile={material.id}
              to={wide ? besideMaterialsPath(material.id) : materialPath(material.id)}
              replace={opened}
              aria-current={known === material || undefined}
              onClick={(event) => {
                if (!wide) {
                  keepMaterialPlace(find, materials ?? [], { id: material.id, element: event.currentTarget })
                } else if (!opened) {
                  keepPlace(material.id)
                }
              }}
            >
              <MaterialCard material={material} />
            </Link>
          )}
        />
      </div>
      <div className="desk__side">
        {opened && (
          <section className="material-beside" data-tab-content aria-label={known?.name ?? '新增材料'}>
            <div className="material-beside__head">
              <h2>{known?.name ?? '新增材料'}</h2>
              <button type="button" className="button button--quiet button--small" onClick={close}>
                關閉
              </button>
            </div>
            <MaterialEditor
              key={item}
              id={known?.id ?? null}
              known={known}
              listed={materials ?? undefined}
              staysOpen
              onAdded={put}
              onStored={(stored) => {
                if (known) {
                  replace(stored)
                } else {
                  put(stored)
                  leaveQuietly(() => navigate(besideMaterialsPath(stored.id), { replace: true }))
                }
              }}
              onDeleted={(gone) => {
                library.set((materials ?? []).filter(({ id }) => id !== gone))
                leaveQuietly(close)
              }}
            />
          </section>
        )}
      </div>
      <AppNav />
    </main>
  )
}

export default MaterialsPage
